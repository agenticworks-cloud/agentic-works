# 910 — Going public: a private repo to work in, a public one that gets only what was reviewed

A design, 2026-12-08. Sean agreed to its main lines as they were played back ("correct", "looks good"), and approved
the written design the same day ("yes").

Status: built on works5 and merged locally into main in d27fa00 (2026-12-09); on GitHub's main through PR #9 (2026-12-10). The switch-over's steps 1 to 5 were done on 2026-12-10: the private repo is `agenticworks-cloud/awp` and its clone points there, [note 911](911-repo.security-review.md)'s review is set up, and `agenticworks-cloud/agentic-works` is the new public repo, empty, with its settings, its two rulesets and the App. Check main (step 6) ran the same day and found 16 lines that point to the company; those names, and their other copies, were made up in c1929a82 ([Checking main](#check)). That commit reached GitHub's main through PR #10, whose review passed and merged it, and Sean ran the first publish (step 7) on 2026-12-11: `5928f04`, "First public version", with the files of GitHub's main `2f649838`. It brought release v1.1.37; that release was deleted from both repos the same day, its tags kept, and the Marketplace listing, 1.1.18 to 1.1.37, was unpublished ([Releases and tags](#releases)). From outside (step 8): one branch and one commit, the tag on it, pull requests restricted; and on 2026-12-11 a push with Sean's account, of a new branch and a new tag at main's head, was refused ("Cannot create ref due to creations being restricted"). Since PR #11 (2026-12-11, public commit `41907eb3`), `make release-publish` makes a release only from files the public repo's main has ([Releases and tags](#releases)). The build plan was deleted in this commit; `git show f7cbce540eedba73abfff44f03528f194bb5916a:docs/superpowers/plans/2026-12-08-going-public.md` prints it. This status merged locally into main in `f16ab64`.

What Sean said or asked for is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. The company's
name is taken out of Sean's words, as "…".

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [What it is for](#why) | Why two repos, and not a review on his machine |
| [Goals, and what it is not](#goals) | |
| [Constraints](#constraints) | |
| [What it stands on](#today) | The review, the releases, the name in the repo, GitHub's rules |
| [The two repos](#repos) | Their names and settings, and the rules on the public one |
| [Publishing](#publish) | When it runs, what goes out, when it stops |
| [Releases and tags](#releases) | What a release may hold, `make release-publish`, and the copy |
| [The App](#app) | The one credential that writes to the public repo |
| [Checking main](#check) | Today's files read once, in full; merges the review didn't pass |
| [The switch-over](#switch) | In order: Sean's steps and the build's |
| [The flows](#flows) | A change from push to public; what the public repo refuses; a key the review missed |
| [Which file does what](#files) | What the build adds and changes |
| [Left to the builder](#builder) | |
| [Decided for the build](#decided) | The calls made while planning it |
| [Known limits](#limits) | |

<a id="asked"></a>

## Asked

All on 2026-12-08, unless dated.

- 2026-12-07, in note 911, on a check on his machine before each push, since a pushed branch of a public repo is
  public before the review runs: "no not at this point. i'll deal with that later".
- "agentic-works github repo, currently is private, i'm plannnig to move it to public soon. however, i'm worried about
  crednetails leak, or, … company releavent pieces go out by mistake. i can move the auto reviewer function to local,
  but, then i cannot move on to the next task quicker waiting for the review. i sort of like the mental that auto
  review is happening on github".
- Who comes to it once it is public: "individuals checking out? hackers? maybe some companies?"
- To the playback: changes come only from him and his agents, and nobody outside sends PRs, at least at first;
  "hackers" means people hunting for keys and company details, and people hunting for bugs in the extension's own code
  is a separate worry, left out; companies looking at it see nothing that ties it to the company: "correct".
- Offered: this repo stays where he pushes and where the review runs, and a public repo gets main only after that.
  Asked: "how will the public one gets synchronized from the private?", then "and in github, we can enforce that only
  the private repo can make upate to the public?"
- On issues in the public repo: "pple opening issues is fine".
- To the switch-over's playback (rename, the review, the public repo, one full check, the first publish, and what it
  buys): "looks good".
- After the builder check, on the PRs that land main, titled "Land main at <commit>": I suggested the PR be titled by
  what it brings, and Publish use that title as it is. "do as you suggest".
- On the private repo's name, after I had proposed `agentic-works-private`: "can we do agentic-works-p?" (Renamed again
  on 2026-12-09: "can we change the private repo name to awp?"; the private repo is now `awp`.)
- Asked whether the note describes what he wants built: "yes".
- 2026-12-11, after the first publish, on releases: "make release or publish should do that from the public repo, which
  by then should be blessed". To the check that does it, in [Releases and tags](#releases): "yes".
- 2026-12-11, on the Marketplace listing, which still had 1.1.18 to 1.1.37: "can we delete all existing version,
  everything and publish a new one?" Told that a removed extension's name can't be used again, he unpublished it.

<a id="why"></a>

## What it is for

Sean wants the repo public, with no credential in it and nothing that ties it to the company *(Sean)*. Note 911 built
the gate: TruffleHog and a model read every PR into main before it merges. But a gate on GitHub runs after the push,
and once the repo is public the push itself is the leak: a branch, its commits and their messages, a PR's title and
description are public the moment they land, and bots that watch public pushes pick up keys within minutes. The
review would keep a leak out of main, not out of the hands of the people looking *(Sean: "hackers")*. Moving the
review to his machine would close that, but every push would then wait for it, and Sean wants to push, move on, and
have the review run on GitHub *(Sean)*.

Making this repo public would also publish everything it already holds on GitHub: every branch, every PR with its
commits (GitHub keeps them after a branch is deleted), the review comments and the Actions logs.

So the work stays where it is, private, and the public sees only what came out the other end: a second repo, public,
that gets main after each merge and nothing else *(my call, agreed in the playback)*. The way Google and Meta publish
code from private repos (Copybara, ShipIt) is the same idea.

<a id="goals"></a>

## Goals, and what it is not

Goals:

1. Nothing reaches the public before the review has read it *(Sean)*: only what merged into the private repo's main
   is published, and a merge goes out by itself only when its review passed *(my call)*.
2. Sean works as he does now: push, open a PR, move on, with the review on GitHub *(Sean)*. Publishing runs by itself
   after each merge; it is never a step to remember *(my call)*.
3. Only the publishing step can change the public repo; not Sean, an agent or another app by mistake *(Sean asked
   whether GitHub can enforce it)*.
4. The public repo holds files only: no branch, commit message, PR description, author's name or address, review
   comment or log of the private repo. Each public commit carries its PR's title, nothing more *(my call)*.
5. People can open issues on the public repo *(Sean)*.
6. Releases reach the public repo, so the installer and its links work for everyone; a release holds only what the
   review read and npm's packages *(my call)*.

What it is not:

- Not a way in for outside PRs: nobody outside sends them yet *(Sean: "correct")*. Pull requests are turned off on
  the public repo, a setting GitHub added in February 2026, and the README says to open an issue instead
  *(my call)*.
- Not about people hunting for bugs in the extension's own code *(Sean: "correct")*.
- Not a check before a push. Pushes land in the private repo, so none is needed; this settles what note 911 left for
  later.
- Not a sweep of the private history. It stays private; today's files are read once, in full, instead
  ([Checking main](#check)). This settles note 911's other open item.
- Not a review of what people type on GitHub: issues, and Sean's replies on them, go public as they are written. They
  are his to watch.
- No change to how note 911 reviews a PR. The review gains one mode, run by hand ([Checking main](#check)).

It fails, even if it works, if:

- anything reaches the public repo that didn't merge into the private main, or that no review read, a release's
  files included;
- a merge whose review didn't pass goes public without Sean saying so;
- the publishing step rewrites the public history or force-pushes;
- the public repo accepts a push from anyone or anything but the App;
- the App's key can write anywhere but the public repo (and, since [note 930](930-site.through-review.md), the site
  repo), or shows in a log;
- Sean has to wait on his machine for a review, or do something by hand after a merge the review passed.

<a id="constraints"></a>

## Constraints

- The repo is to be public: nothing committed names the company (`test/noCompanyNames.test.js` checks). Tests use
  Acme Works and Example.
- No key in the repo, a log or a comment. The App's key is a secret of one environment of the private repo; each run
  makes two tokens, each for one repo (the public repo, and the site repo since
  [note 930](930-site.through-review.md)), good for an hour at most.
- Actions pinned by commit, as the review's are; Node 24, as the review; no new npm dependency.
- Tests never call GitHub: local bare repos stand in for both repos, as in the review's tests
  (`.github/security-review/test/gitRepo.js`).
- Nothing goes into the .vsix: `.vscodeignore` already leaves `.github/**` out.

<a id="today"></a>

## What it stands on

As it stood on 2026-12-08, before the build; the larger changes since are noted.

- **The review of PRs** (note 911; set up on 2026-12-10). TruffleHog and a model read every PR into main: every line its
  commits add, its paths, its commits' messages and authors, its title, branch name and description, and its images.
  The status "Security review", set on the PR's head commit, passes only when it found nothing; then the Merge job
  merges the PR with the workflow's own token (`PUT /repos/{repo}/pulls/{n}/merge`, `merge_method: merge`, no message
  of its own). main's ruleset takes changes only through PRs, as merge commits, and requires TruffleHog's check alone,
  so a PR the review stopped can still be merged by hand *(Sean, in note 911)*. The review reads two parts at a time
  and stops at 25 minutes, in a job of 30.
- **How work reaches GitHub's main.** The works sessions merge into main on Sean's machine; lately main has gone to
  GitHub through a PR from the branch `land`, titled "Land main at <commit>" (#6 and #7). Since #10 (2026-12-10) each is
  titled by what it brings, as [Publishing](#publish) asks.
- **A push made with a workflow's own token (`GITHUB_TOKEN`) starts no workflow**, except `workflow_dispatch` and
  `repository_dispatch`. So the Merge job's merges start no `push` workflow; Sean's merges by hand do.
- **A merge commit's message.** With a repo's merge commit message set to the PR's title, GitHub writes the title and
  the PR's number on its first line, `Title (#N)`. Its classic message is `Merge pull request #N from owner/branch`,
  with the title on the third line.
- **Releases.** `make release-publish` creates the release `v<version>`, with the installer and the .vsix, on
  `agenticworks-cloud/agentic-works` (since the rename `agenticworks-cloud/awp`, and `Publish` copies the release out:
  [Releases and tags](#releases)), tagged at a HEAD that origin's main has (it refuses any other). Agentic Works
  Audio's step pushes its tag, `agentic-works-audio-v<V>`, to the same repo through GitHub's API
  (`scripts/audio-release.js`, `REPO`); Audio itself goes to the Marketplace. The installer downloads from
  `https://github.com/agenticworks-cloud/agentic-works/releases/...`, and `make release-site` copies the published
  installer into the Pages site (its own repo, `agenticworks-cloud.github.io`; since
  [note 930](930-site.through-review.md) the site's files are awp's `site/`, so `release-site` makes a branch
  `site-install-<version>` of local main, with `site/install` replaced, for a PR; Publish's site target then copies it
  out). A .vsix is built
  from the working tree, filtered by `.vscodeignore` alone, so a file git ignores, such as a part's `.superpowers/`
  mockups, would go in; none is there today.
- **The name in the repo.** 17 files name `agenticworks-cloud/agentic-works`: the installer, the Makefile,
  `package.json`'s `repository`, `agentic-works.json`, Audio's package, README and release script, their tests, the
  README and notes. Two notes link to this repo's PRs: note 710 to #4, note 250 to #5.
- **The names the tests keep out.** `test/noCompanyNames.test.js` keeps the company's names in base64, and
  `test/noOldName.test.js` the extension's earlier working name; anyone can read both once they are public. Note 911
  left moving them out for later, and neither may appear in the public repo *(Sean's rule)*. The build moved both out of
  the repo ([Decided for the build](#decided)).
- **GitHub's rules.** A ruleset can keep everyone off its bypass list from creating, updating or deleting branches and
  tags, and from force-pushing, whichever way they come: a push, the web editor, a PR's merge. A GitHub App can be on
  the bypass list. An owner can always change a ruleset. Since February 2026 a repo can turn pull requests off. Since
  October 2025 its releases can be immutable: once published, a release's files and tag can't change, though its
  title and notes can; a draft can change until it is published. A GitHub App can push files under
  `.github/workflows/` only with the Workflows permission.
- **Push protection**, free on public repos and off until turned on, refuses a push holding a key of a kind GitHub
  knows. GitHub's documentation doesn't say whether it checks a GitHub App's pushes, and its team once said bots were
  left out for a time. This design doesn't count on it.
- **Size.** Today's main holds 684 files: 675 of text, 12.7 MB, and 9 PNG images, 0.6 MB. Two strings in the agents
  part's tests are shaped like keys, an Anthropic one and a Slack one, both shorter than real keys of their kinds.

<a id="repos"></a>

## The two repos

- **Private: `agenticworks-cloud/awp`**, this repo renamed *(Sean: "can we do agentic-works-p?", then on 2026-12-09:
  "can we change the private repo name to awp?")*. All of
  it stays: its history, branches, PRs, the review, TruffleHog, main's ruleset, its releases. Sean and the agents push
  here as today. Its merge commit message is set to the PR's title alone (Settings, General, Pull Requests, Allow
  merge commits: "Default to pull request title"), so [Publishing](#publish) can take the title from the merge.
- **Public: `agenticworks-cloud/agentic-works`**, new, taking the old name, so the installer, the README's links and
  `package.json` point at it unchanged *(my call)*. Its settings *(my call; issues are Sean's)*:
  - issues on *(Sean)*; pull requests, discussions, wiki, projects and Pages off;
  - Actions off: the workflow files arrive with everything else and never run there;
  - releases immutable;
  - secret scanning and push protection on; Dependabot's alerts on and its updates off, as it would open PRs;
  - two rulesets, one over all branches and one over all tags: creating, updating and deleting restricted, force
    pushes blocked. The bypass list holds the App alone, always; not the admin role, so Sean's own pushes are refused
    too.
- **The organization:** members' base permission at most read, and the App installed on the public repo only
  *(my call)*; since [note 930](930-site.through-review.md), on the site repo too.

<a id="publish"></a>

## Publishing

A workflow of the private repo, `Publish` (`.github/workflows/publish.yml`), and its script, which has a
[README](../../.github/publish/README.md) that links back here.

**When it runs:**

- when a run of `Security review` completes (`workflow_run`): the Merge job's merges, and [Checking main](#check);
- on a push to main: Sean's merges by hand;
- by hand (`workflow_dispatch`, on main), with the options below, and at the end of `make release-publish`
  ([Releases and tags](#releases)).

One run at a time *(my call)*: automatic runs wait in one queue and runs by hand in another, so a run by hand is never
dropped for a newer automatic one. Should two meet, the second's push is refused as not a fast-forward, and it starts
over once from the fetch. A run that finds nothing new does nothing. Each run works from what the public repo holds,
so a failed or skipped run is caught up by the next.

**What a run does:**

1. Fetches the private main, with the workflow's own token, and the public main, with the App's.
2. Finds where the public repo left off: the newest commit on the private main's first-parent line whose files are
   exactly the public head's (the same tree). Nothing else is stored.
3. Takes each first-parent commit after it, oldest first. Each must be the merge of a PR; main's ruleset allows
   nothing else, so anything else means the rules were changed. A merge goes out by itself only when *(my call)*:
   - the review passed on the commit it merged: the status "Security review" on its second parent. That covers the
     Merge job's merges, and Sean's merges by hand of a PR the review passed, such as one that changes `.github/`;
   - or "Main check" passed on the merge itself ([Checking main](#check));
   - or Sean named its PR in a run by hand (`allow`, below).

   Any other merge stops the run there: a PR merged by hand after the review found something, or one no review read.
4. Makes one public commit for each, but none for a merge that changes no file *(my call)*:
   - the same files as that merge;
   - the parent: the public commit before it;
   - the message: the PR's title as the merge recorded it: its first line without the trailing ` (#N)`, since in the
     public repo #N would link to its own issue N; or, from GitHub's classic message, the title on its third line.
     Never the branch name, the PR's description, or the title as it is now: one edited after the merge was never
     reviewed. So a PR into main is titled by what it brings, as the public will read it; the one that lands main
     too, say "Email: the emails that need you on the Activity Bar (note 320)", not "Land main at <commit>"
     *(Sean: "do as you suggest")*. Publish takes the title as it is;
   - the author and the committer: the App's bot account; the author's date: the merge's.
5. Pushes them one at a time, each a fast-forward of the public main; never a force push. Since
   [note 930](930-site.through-review.md), the site repo's commits go out next, the same way.
6. Copies tags and releases ([Releases and tags](#releases)).
7. Writes what it published to the run's summary: how many commits, and the public commit ids. Never a file's
   content.

**When it stops**, the run fails and its summary says why:

- the public head's files match no commit of the private main (the public repo was changed past its rules, or its
  history rewritten by hand without keeping a private commit's files at its head): nothing goes out;
- a first-parent commit isn't a PR's merge, a merge goes out by none of the three ways above, or the push of a
  merge's commit is refused: the merges before it are out, it and those after it wait, and the summary names its PR.
  For a merge the review didn't pass, the summary tells Sean the two ways on: [Check main](#check), or Publish by
  hand with `allow`. For a refused push it says why, from GitHub's answer: push protection found what looks like a
  key, at a file and line, never the key; or the rules or the App's key are wrong.

Later runs stop at the same place until the cause is dealt with.

**By hand** (Actions, Publish, Run workflow, on main):

- `allow`: the numbers of PRs whose merges may go out though their review didn't pass, once Sean has looked.
- `first`: the first publish, into the empty public repo: main's files as one commit, "First public version". Only
  after Check main has read every file of a commit of main, and only when every merge after that commit goes out by
  one of the three ways. When that check found something, `first` also needs `checked`: Sean's word that he has dealt
  with each finding, a real one through a PR, a false alarm by letting it stand *(my call)*. An automatic run never
  publishes into an empty repo.
- `as-one-commit`: everything from the public head to main's head as one commit, "Update", with no titles; each merge
  in it still has to go out by one of the three ways. For a merge that must never appear on its own: a key the review
  missed, refused at the door ([The flows](#flows), 3).

These are Sean's alone. Agents run as him on GitHub, so nothing there can tell their runs from his; the rule is
written where an agent would look before running one, in each option's description, and the summary speaks to Sean
*(my call)*.

<a id="releases"></a>

## Releases and tags

- `make release` refuses a .vsix holding a file that is neither tracked by git, or a copy the build makes of one, nor
  an npm package, for Agentic Works and for Audio alike *(my call)*.
- `make release-publish` works as today, against the private repo's new name: the GitHub release, its tag and Audio's
  tag are made there *(my call)*. At its end it starts `Publish` by hand, on main.
- A release holds only what is public already *(Sean)*. `make release-publish` refuses unless a commit on the public
  repo's main has HEAD's files, and unless `dist/`'s .vsix holds only those files and npm packages and its installer
  is the one they make. Audio's .vsix is built from HEAD already. Without this, Audio's Marketplace publish, which goes
  out before `Publish` runs, could hold a file of a merge `Publish` stops at, and a `dist/` built at another commit
  could hold files that aren't public *(my call)*.
- It compares files, not commits: the public repo's commits are `Publish`'s own, so the release and its tags are still
  made in the private repo, at HEAD *(my call)*.
- After those checks, and before anything goes out, VirusTotal scans the .vsix, and the release's notes link to the
  result ([note 921](921-release.scans-by-others.md#the-scan-of-each-release)).
- `Publish` copies tags named `v*` and `agentic-works-audio-v*` to the public repo, each on the first public commit
  that holds the tagged commit: the one made from the merge that brought it into main, or, for a tag made before the
  first publish, the first public commit. A tag whose merge isn't public yet waits for a later run, and the summary
  says so. Of the tags made before the first publish, only the latest of each kind is copied *(my call)*.
- With a `v*` tag goes its release: its name, notes and files. `Publish` makes it as a draft, puts its files in, then
  publishes it; a draft a failed run left is finished by the next. Once published, the public repo's immutable
  releases keep its files and tag as they are, and `Publish` never changes it.
- So the first publish brings the latest release, and `releases/latest` works for everyone. That release's tag is on
  the first public commit, whose files may be a little newer than the release's.
- The first publish brought v1.1.37. It was deleted from both repos on 2026-12-11, and both tags kept *(Sean)*. A
  release is removed in that order, the private one first: for every public `v*` tag, `Publish` makes a missing public
  release from the private one, and GitHub lets no release take the tag of a deleted immutable one, so a public release
  deleted alone would be made again, or fail, on every run. The next release, 1.1.38 (2026-12-11), was built from main
  as read.
- The Marketplace listing, `agenticworks.agentic-works`, is unpublished *(Sean, 2026-12-11)*: 1.1.18 to 1.1.37 went
  there by hand ([note 101](101-agentic-works.md)). Unpublished, not removed: since March 2026 the Marketplace never
  lets a removed extension's name be used again, even by its own publisher
  ([its announcement](https://github.com/microsoft/vsmarketplace/discussions/1708)), and it offers no way to remove a
  single version. Nothing installs Agentic Works from there: the installer installs its own .vsix.
- `make release-site` checks the installer at the public URL; when it isn't there yet, it says to wait for `Publish`
  rather than to run `make release-publish` again. Once it matches, it no longer touches the site repo: it makes the
  branch `site-install-<version>` of awp's local main with `site/install` replaced, and the front page's link to that
  release's scan with it, and Sean pushes it and opens the PR ([note 930](930-site.through-review.md)).

<a id="app"></a>

## The App

- A GitHub App of the organization, "Agentic Works Publisher" *(my call: the name)*: Contents read and write,
  Workflows read and write (the public commits carry `.github/workflows/`, which an App can't push without it), and
  Metadata read; nothing else; no webhook; installed on the public repo and the site repo
  ([note 930](930-site.through-review.md)).
- Its private key is a secret, and its id a variable, of the private repo's environment `publish`, which runs on main
  only.
- Each run makes two installation tokens, each for one repo (`actions/create-github-app-token`, pinned by commit),
  good for an hour at most: one for the public repo, used for its fetch, push, tags and releases; one for the site
  repo, with contents write only, used for its fetch and push (note 930). Neither can write to the other repo, and
  neither is ever printed.
- An App, not a deploy key: a deploy key can push but can't make releases *(my call, said in the chat)*.

<a id="check"></a>

## Checking main

"Check main" is a mode of the review, run by hand (Actions, Security review, Run workflow, on main) *(my call)*. It
reads what Publish would put out next (the review's [README](../../.github/security-review/README.md) says how to
run it), with the review's three checks: TruffleHog, set up as the secret scan is (`--results=verified,unknown`); the
private words, exactly; and the model, with the public and the private rules.

- While the public repo is empty, it reads every file of main's head and every path, images as images. That is the
  first publish's check *(agreed in the playback)*: the review reads PRs and starts once it is set up, so the model
  has never read today's files. When it finds something, Sean deals with each finding: a real one through a PR, which
  the review reads like any other, a false alarm by letting it stand. Then `first`, with `checked`; it doesn't read
  every file again *(my call)*.
- After that, it reads each merge Publish would stop at, after the public head: its changes, its paths and its PR's
  title. That is for a PR merged by hand when the review couldn't run, out of credit say, so that the model reads it
  rather than Sean. A false alarm would only be found again; for that, there is `allow`.

It reports in the run's summary as the review's comment does: a file and a line, never a private word. It sets the
status "Main check" on each merge it read, or on main's head when it read every file, saying which, and passing when
it found nothing. Its run's end starts Publish, as any run of the review does. It runs as a job of its own, with a
limit of 3 hours and a queue of its own, so neither a PR's review nor another Check main cancels it; and with a size
limit of its own, the variable `CHECK_SIZE_LIMIT_TOKENS`, 6,000,000 tokens in when unset, since the PR limit
(1,500,000) is too small for today's files *(my call)*.

What the first one costs, at Claude Opus 5.5's $4 a million tokens in and $20 out *(an estimate)*: 12.7 MB of text is
about 3.2 to 4 million tokens, $13 to $16 in, read in about 29 parts of 450,000 characters, as the review cuts up a
large PR. Each part's answer, thinking included, is at most 64,000 tokens, $1.28. About $20 to $35 in all, and at most
about $55. The review's workspace has a limit of $50 a month (note 911), so Sean raises it for the month of the check;
the plan's $200 a month of API credit pays for it.

The first one, on 2026-12-10, measured more. Main had grown to 740 paths and 14.9 million characters, and at about 2.3
characters a token, not 3.2 to 4, that is 6.46 million tokens in 34 parts. The first run stopped at the 6,000,000
limit before any model call, so it cost nothing. With `CHECK_SIZE_LIMIT_TOKENS` set to 7,000,000 on the environment
`security-review`, the second read every part in 191 seconds: 6.42 million tokens in and 30,000 out, about $26 at the
prices above.

It found 16 lines that point to the company; the model flagged one or two lines of each name. A search of the tree for
the same names found about 320 more lines, mostly in tests, and c1929a82 made all of them up.

The secret scan's run over the whole history (Actions, Secret scan, Run workflow) is still worth doing once: a key in
the private history doesn't go public, but it is still a key to change. It doesn't hold up the first publish
*(my call)*.

<a id="switch"></a>

## The switch-over

Done on 2026-12-10 and 2026-12-11; the status at the top says how it went.

In this order *(my call, agreed in the playback)*. Sean's steps are on GitHub, in the Console and in his clones; the
build's are code, through a PR like any other.

1. **Rename** this repo to `awp` (Sean). GitHub sends the old name to it until a repo takes the old
   name.
2. **Point every clone at the new name** (Sean, or an agent on his word): `git remote set-url origin
   https://github.com/agenticworks-cloud/awp.git` in `/git/agentic-works` covers its worktrees; any
   other clone, on any machine, needs its own. This must be done before step 4: once the public repo takes the old
   name, a fetch through it comes from the public repo, and a push goes there and is refused.
3. **Set up the review** as note 911 says, with the new name in the sign-in rule (its subject in GitHub's immutable
   form, `repo:agenticworks-cloud@361770995/awp@1469286222:environment:security-review`, and the workflow ref
   `agenticworks-cloud/awp/.github/workflows/security-review.yml@refs/heads/main`); and set the merge commit message
   to the PR's title (Sean).
4. **Make the public repo** under the old name, empty, with the settings and rulesets of [The two repos](#repos);
   make the App, install it there, and put its key and id in the environment `publish` (Sean).
5. **Merge the build:** `Publish`, Check main, the release check, the Makefile and Audio's `REPO` on the new name, the
   notes' links to old PRs, and the tests' names moved out of the repo ([Which file does what](#files)). The review
   reads it like any PR; it changes `.github/`, so Sean merges it by hand.
6. **Check main**, every file: Sean raises the review workspace's limit first, then starts it, and deals with what it
   finds ([Checking main](#check)).
7. **Publish first** (`Publish` by hand, `first`, with `checked` if the check found anything). The latest release goes
   with it. From then on, each merge into main is a public commit under its PR's title, so whoever lands main titles
   that PR by what it brings *(Sean)*.
8. **Check from outside** (Sean): the public repo and its one commit, the installer's `releases/latest` link, a push
   to the public repo refused, no way to open a pull request, and the release's files locked.

<a id="flows"></a>

## The flows

1. A change, from push to public:

```
Sean, an agent          private repo            Security review              Publish               public repo
       |                      |                        |                        |                       |
       |-- push, a PR ------->|                        |                        |                       |
       | [moves on]           |                        |                        |                       |
       |                      |-- the PR ------------->|                        |                       |
       |                      |                        | [nothing found]        |                       |
       |                      |<-- merge --------------|                        |                       |
       |                      |                        |-- completed ---------->|                       |
       |                      | [or Sean merges by     |                        |                       |
       |                      |  hand: his push to     |                        |                       |
       |                      |  main starts Publish]  |                        |                       |
       |                      |<-- fetch main, statuses ------------------------|                       |
       |                      |                        |                        | [the App token: for   |
       |                      |                        |                        |  the public repo only]|
       |                      |                        |                        |-- fetch main -------->|
       |                      |                        |                        | [the public head has  |
       |                      |                        |                        |  M0's files]          |
       |                      |                        |                        | [each merge after M0  |
       |                      |                        |                        |  whose review passed: |
       |                      |                        |                        |  one commit, its      |
       |                      |                        |                        |  files and PR title]  |
       |                      |                        |                        |-- push each in turn ->|
       |                      |                        |                        |<-- accepted ----------|
       |                      |                        |                        |-- tags, releases ---->|
```

   Since [note 930](930-site.through-review.md), the same run then gives the site repo, with the App's second
   token, one commit for each of those merges that changed `site/`, up to the public head and no further. Its flows
   are in that note.

2. What the public repo refuses:

```
 Sean, an agent, an app                public repo (rulesets)                  Publish (App)
            |                                     |                                  |
            |-- git push, any branch or tag ----->|                                  |
            |<-- refused: not on the bypass list -|                                  |
            |-- an edit on GitHub's web --------->|                                  |
            |<-- refused -------------------------|                                  |
            |-- open a pull request ------------->|                                  |
            |<-- no: pull requests are off -------|                                  |
            |-- change a release's files -------->|                                  |
            |<-- refused: it is immutable --------|                                  |
            |                                     |<-- push main, fast-forward ------|
            |                                     |-- accepted --------------------->|
```

3. A key the review missed, the failure that matters most:

```
   Sean               private repo                  Publish (App)                    public repo
     |                      |                             |                               |
     |                      | [merge M holds a key        |                               |
     |                      |  the review and             |                               |
     |                      |  TruffleHog missed]         |                               |
     |                      |-- starts Publish ---------->|                               |
     |                      |                             |-- push M's commit ----------->|
     |                      |                             |<-- refused -------------------|
     |                      |                             |                               | [push protection
     |                      |                             |                               |  knew the key]
     |                      |                             | [the run fails;               |
     |                      |                             |  later runs stop at M]        |
     |<-- a failed run, naming M's PR --------------------|                               |
     | [changes the key]    |                             |                               |
     |-- PR: drop the key ->|                             |                               |
     |                      | [reviewed, merged]          |                               |
     |-- Publish by hand, as-one-commit ----------------->|                               |
     |                      |                             |-- one commit: main's files -->|
     |                      |                             |<-- accepted ------------------|
```

The merges before M are out by then. When push protection doesn't know the key, or doesn't check the App's pushes,
the push is accepted and the key is public: Sean changes it and removes it through a PR, and the public history keeps
it until he rewrites that history by hand ([Known limits](#limits)). A test string push protection takes for a key
goes the same way, without a key to change: a PR that changes the string, then `as-one-commit`.

<a id="files"></a>

## Which file does what

- `.github/workflows/publish.yml`: `Publish`, its triggers, options and queues, the environment `publish`. On the
  private repo it reads contents, statuses and PRs; the App's token is for the public one, and a second token of the
  App, for the site repo alone, goes in as `SITE_TOKEN` with `SITE_REPO` ([note 930](930-site.through-review.md)).
- `.github/publish/`: its script and README, with tests in `.github/publish/test/`: the steps of
  [Publishing](#publish) and of [Releases and tags](#releases), and the site target (`test/site.test.js`, note 930).
- `site/`: the Pages site's files, which Publish copies to the site repo; `make release-site` makes the branch that
  puts a release's installer in `site/install` (note 930) and its scan's link on the front page (note 921).
- `.github/security-review/` and `.github/workflows/security-review.yml`: Check main (`check.js`), run by hand, in a
  job of its own with its limits, queue and status; the workflows' tests (`test/workflows.test.js`) read
  `publish.yml` too.
- `test/noCompanyNames.test.js` and `test/noOldName.test.js`: their names come from a file git doesn't track, in the
  clone's own `.git` folder, which its worktrees share, read by `test/privateNames.js`; without it they say so and
  skip. The build writes that file on Sean's machine from today's lists before taking them out of the tests
  *(my call)*.
- `scripts/vsix-check.js`, `Makefile` and `test/package.test.js`: `release` checks what each .vsix holds
  ([Releases and tags](#releases)); `release-publish` on `agenticworks-cloud/awp`, only from files the public repo
  has, starting `Publish` at its end; `release-site`'s message when the installer isn't public yet, and its branch
  `site-install-<version>` (note 930); `test` runs
  Publish's tests. `installer/test/test_release.py` checks those two rules.
- `scripts/virustotal.js` and `test/virustotal.test.js`: what VirusTotal says of a release's .vsix, asked by both rules
  ([note 921](921-release.scans-by-others.md#the-scan-of-each-release)).
- `scripts/audio-release.js` and `test/audioRelease.test.js`: `REPO` the new name, and Audio's .vsix checked as
  Agentic Works' is.
- `README.md`: a line that Agentic Works takes issues, not pull requests, since its changes come from its maintainer.
- Notes 710 and 250: their links to PRs #4 and #5 point at the private repo, where those PRs are.
- Note 911: its setup with the new name, and its two open items pointing here.
- Note 101's list: an entry for this.

The installer, `package.json`, `agentic-works.json`, Audio's package and README, the README's links and the other
notes keep the old name, now the public repo's *(my call)*.

<a id="builder"></a>

## Left to the builder

- The script's shape, within the review's style: Node, no new dependency, plain `git` and GitHub's REST API.
- How Check main reuses the review's code, how it reads a whole tree and a run of merges, how many parts it reads at
  a time, and how it signs in again as its tokens run out.
- How a run finds a merge's PR, reads tags, releases and statuses, and retries GitHub's passing errors.
- How the release check tells a copy the build makes from a stray file.
- The wording of the summaries, the failures and the options' descriptions.

Settled while planning the build: [Decided for the build](#decided).

<a id="decided"></a>

## Decided for the build

All my calls, made while planning the build (2026-12-08). A decision changed during the build is changed here, in the
same commit; the plan holds only its steps and the code's names.

**The names the tests keep out**

- They are in `info/private-names.json` in the clone's git folder (`git rev-parse --git-common-dir`), which its
  worktrees share, written once on Sean's machine from today's lists, readable by him alone.
- Two groups, `company` and `oldName`, each with its patterns (a source and flags), strings they must match and
  strings they must not. The tests check those first; a failure names the group and the string's number, never the
  string.
- No file: the tests say so, naming its path, and pass. A file that isn't as described: they fail. Nothing in the
  repo hints at a name.

**The release check** (`scripts/vsix-check.js`)

- A .vsix may hold vsce's own two files at its top (`extension.vsixmanifest` and `[Content_Types].xml`); anything in
  a `node_modules` folder; vsce's copy of the package's README or CHANGELOG, whose links vsce rewrites, while that
  file is tracked and unchanged since the last commit; and any file whose bytes are those of a file of the last
  commit: a tracked file as committed, or a copy the build makes of one, such as `LICENSE.txt` and Audio's engine.
  Anything else stops it, naming up to 20 files.
- It runs first in `make release`, in Audio's build before the build notes its commit, and in `make test-package`.
  So a release is built from committed files: one built from a changed working tree stops.

**Releases**

- `make release-publish` makes the release and its tag in `awp`, then starts Publish there
  (`gh workflow run publish.yml --repo agenticworks-cloud/awp --ref main`).
- `release-publish-check`, after its two checks, fetches the public repo's main (`git fetch --no-tags`, which writes
  only `FETCH_HEAD`) and looks for HEAD's tree among the trees of all its commits, so merges published since HEAD
  don't matter. After a run with `as-one-commit`, only its last merge's files are there, so a release is made from
  that merge or a later one. A fetch that fails stops it. `AGENTIC_WORKS_PUBLIC_REPO` names a local repo instead, for
  the tests.
- `release-publish` checks `dist/` against HEAD with its other checks, before Audio's publish: `scripts/vsix-check.js`
  on its .vsix, and the installer made again from HEAD's files and that .vsix, byte for byte.
- `make release-site`, when the installer isn't public yet, says to wait for Publish and run it again.

**Check main**

- TruffleHog runs as its container (`ghcr.io/trufflesecurity/trufflehog:3.100.1`, `filesystem`,
  `--results=verified,unknown`), since its action can't read a folder, over exactly the files Publish would put out:
  every file of main's head, or each merge's added and changed files, whole, as the merge left them. Of what it finds
  the check keeps the detector's name, whether it was verified, the file and the line; never the key.
- The model reads two parts at a time, as in the review; the check stops at 170 minutes, in a job of 180.
- The merges it reads: those after the public head on main's first-parent line that are PRs' merges, change a file,
  and have neither the review's pass on the commit they merged nor a passing "Main check". None: it says there is
  nothing to read, sets no status, and passes.
- It sets "Main check" only when it read all it set out to: on main's head, "Every file: nothing found" or, say,
  "Every file: 2 findings, 1 not read"; on each merge, "This merge: …". It passes only with no finding and nothing
  unread. A finding it can't tie to one merge counts for each. A check that stopped, or found the public head's files
  in no commit of main, sets none.
- Its summary: a file and a line, the merge, never a private word, rule or key; then what to do.
- It reads the public repo without a token. Its job reads contents and writes statuses and the OIDC token, in the
  environment `security-review`. Note 911's sign-in rule matches it unchanged: its token's subject and
  `job_workflow_ref` are the review's.
- Its queue is `check-main`, never cancelled. The review's PR jobs run on `pull_request_target` alone: a run by hand
  has no PR, and the fork job's condition would otherwise hold.
- It signs in as the review does: the SDK trades a fresh GitHub token for a new Claude API token before each
  10-minute one runs out.
- It never writes a scanned file outside its temp folder: a path that is absolute, or has an empty, `.` or `..` part, is
  left unread, the way a name that isn't valid UTF-8 is.

**Publish**

- The App's key is the secret `PUBLISH_APP_KEY`, and its Client ID, not its numeric App ID, the variable
  `PUBLISH_APP_CLIENT_ID`, both in the environment `publish`. `actions/create-github-app-token` v3.4.0, pinned, makes
  each run's token for `agentic-works` alone, with Contents and Workflows write; and, since
  [note 930](930-site.through-review.md), a second for `agenticworks-cloud.github.io` alone, with Contents write.
- The job reads the private repo's contents, statuses and PRs. A token reaches git only in one call's environment, as
  an HTTP header (`http.extraHeader`, set through `GIT_CONFIG_*`): never in a URL, an argument or the checkout's
  settings (`persist-credentials: false`).
- Every completed run of Security review starts it, whatever its outcome; it reads nothing from that run, only main.
- Two queues, `publish-auto` and `publish-by-hand`, never cancelled.
- A PR's merge: two parents, a title of either form in its message, and GitHub saying that PR merged as this commit.
  `allow` takes every number in what Sean types.
- A merge with the public head's files is passed over before the gate: nothing would go out.
- "Main check" lets a merge out when it passed on that merge itself, whichever way it read it.
- `first` uses the newest of main's last 50 first-parent commits on which Check main read every file.
- Its commits' author and committer are the App's bot (`<slug>[bot]`, `<id>+<slug>[bot]@users.noreply.github.com`);
  the author's date is the merge's, in UTC; the committer's, the run's.
- A refused push, by GitHub's answer: behind, another run having pushed first → the run starts over, once; push
  protection → the file and line, never the key; the Workflows permission; the rulesets; the App's token; anything
  else, git's exit code.
- GitHub's API: no answer or a 5xx is tried again, three tries five seconds apart; a 4xx isn't.
- An empty public repo: an automatic run does nothing and passes; a run by hand without `first` fails, saying how to
  publish first.
- Tags of the kinds `v<numbers>` and `agentic-works-audio-v<numbers>` alone; lightweight, on the public commit; pushed
  one at a time, never forced; one the public repo has is left. Of those made before the first publish, the newest of
  each kind alone; the others are never listed.
- A draft release a failed run left: its files of the same name and size, fully uploaded, stay; the others are
  deleted, the missing ones uploaded, then it is published. A published one is never touched.
- A tag or release that fails fails the run, after its commits are out.
- Its summary: each commit with its PR, a stop and what to do, the tags and releases; its log: counts and short ids.

**The README** gets a section, Issues, before the licence.

<a id="limits"></a>

## Known limits

- Sean is an owner: he can change or switch off the public repo's rules. They stop mistakes, not him on purpose.
- Whoever holds the App's key can push to the public repo and, since [note 930](930-site.through-review.md), to the
  site's.
- Agents run as Sean on GitHub: nothing there can tell their runs of Publish by hand from his. That only he runs it is
  a rule, not a lock.
- Rulesets don't cover releases. Immutable releases keep a published release's files and tag, but Sean, or an agent
  as him, can still edit its title and notes, or delete it; and notes edited by hand in the private repo go out as
  edited.
- The release check is in the Makefile: `scripts/audio-release.js publish`, `vsce` or `gh release create` run by hand
  skip it.
- It checks that `dist/` holds nothing that isn't public, not that it is new: one built before merges that only added
  files, at the same version, goes out without them.
- Issues, and the replies on them, go public unreviewed.
- A key that the review, TruffleHog and push protection all miss is published. Then: change the key, and remove it
  through a PR; it stays in the public history until Sean rewrites that history by hand, with the rules off for it,
  and asks GitHub to clear its cached views. The rewrite has to leave the public head with the files of a commit of
  the private main, or Publish can't find its place again.
- A PR's title becomes a public commit message; one edited by hand in the merge dialog goes as edited, and a title
  that says nothing, "Land main at <commit>" say, goes out as it is and stays.
- A PR merged by hand after the review found something waits for Sean's `allow`, and every merge after it waits with
  it.
- The names the tests keep out are on Sean's machine alone: a clone without them skips those tests. On GitHub, the
  review's private words still look for them.
- A failed `Publish` shows only in the private repo's Actions, and in GitHub's email for a failed run if Sean gets
  those.
- GitHub keeps one waiting run per queue: a run by hand waiting behind another is replaced by a newer one by hand,
  whose options are then the ones that apply.
- GitHub doesn't say how long a job may keep asking for OIDC tokens. Should Check main's sign-in fail late in its 3
  hours, it stops partway, sets no status, and is run again.
- The links to old PRs in notes 710 and 250 work only for Sean.
- The model's findings are examples, not a list: the first Check main flagged one or two lines of each name, and the
  tree held about 320 more. A finding is a name to search the whole tree for.
- `make release-publish` checks the release it makes, not the ones made before it ([Releases and tags](#releases)).
- Unpublishing hides a listing; a copy downloaded while it was listed stays where it went.
