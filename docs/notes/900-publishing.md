# 900 — Publishing and releases

How a change reaches the public repo, a release and the site. The design is 910.

## The repos

- [910](910-repo.going-public.md) — the design: a private repo to work in, and a public one that gets only what was
  reviewed
- [911](911-repo.security-review.md) — the security review of every pull request, for credentials and private words;
  the audit of the npm packages, and Dependabot's own pull requests

## Releases

- [920](920-release.checking.md) — how anyone can check that a release is the public source, and what leaves the machine
- [921](921-release.scans-by-others.md) — scans for malicious code by others: the step that has VirusTotal scan each
  release, and its key; why not a giant npm package; and, not built, a release built by GitHub, an outside reading, the
  extension stores

## The site

- [930](930-site.through-review.md) — the site's own changes go through the same review, and Publish puts them out
