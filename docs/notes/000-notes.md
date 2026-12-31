# 000 — Notes

The notes on how Agentic Works and its parts came to be as they are: for each thing built, what was asked, what was
decided and why, what was built, how it was checked and what is still open. How to use Agentic Works is in the
[README](../../README.md) and in each part's own.

| Range | Area |
| --- | --- |
| [1xx](100-app.md) | Agentic Works as a whole: the one extension, and what every part shares |
| [2xx](200-agents.md) | Agents: the Claude and Codex tabs |
| [3xx](300-teams-and-email.md) | Teams and Email: what comes from Microsoft 365, and Gmail |
| [4xx](400-jira-and-confluence.md) | Jira and Confluence: the Jira part |
| [5xx](500-repos-and-prs.md) | Repos and Pull Requests: what comes from GitHub |
| [6xx](600-needs-you.md) | Needs you: what waits on the user, across Teams, Email, Jira, Confluence and GitHub |
| [7xx](700-permissions-and-secrets.md) | Permissions and secrets: what an agent may do, and what it may see |
| [8xx](800-installing-and-company.md) | Installing, and the company file: getting it onto a machine, and what a company sets |
| [9xx](900-publishing.md) | Publishing and releases: how a change reaches the public repo, a release and the site |

Each range's `x00` note is its overview: it lists the range's notes, and says which one is the design for a topic.

## Adding a note

A note is `docs/notes/NNN-<category>.<topic>.md`, and starts with `# NNN — Title`. Within a range, each category starts
on a multiple of ten, which leaves room to add notes without renumbering. When you add one, list it in its range's
overview. `test/notes.test.js` fails when a note isn't listed, when two have one number, when a new one takes an old
number, when a file names a note that isn't there, and when a link between the repo's Markdown files leads nowhere.

Take a number that neither `main`, as it is now, nor a branch still being worked on uses, and never an old one from the
table at the end. Branches are merged locally, so a note merged since you branched may already hold the number your
branch shows as free.

When your note makes more than ten numbers in a row with no gap, finish your work first. Then show the user how you
would regroup the notes, and move none of them before a yes.

## Names in the notes

The parts began as extensions of their own, and the notes written then call them by those names, as some ids in the
code still do:

| Name in a note | The part |
| --- | --- |
| Perch | Agents, `parts/agents` |
| chirp | Teams, `parts/teams` |
| jay | Jira and Confluence, `parts/jira` |
| kestrel | Pull Requests, `parts/pull-requests` |
| Gannet | Repos, `parts/repos` |

Email, `parts/email`, was made here and has no older name, but its ids start `pigeon`.

## Numbers before 2026-12-22

Until then each part's notes were in the part's own folder, with numbers of their own: 101 was six notes. That day they
all came here and were numbered by area. Four of `docs/notes` kept their number: 101, 105, 110 and 131 (the folders).
Two old ones went to new notes by mistake: 115 on 2026-12-26, and 116 a day later. No other old number is used again, so
one found in an older commit, release or conversation leads to no wrong note, unless it is an old 115 or 116, or was a
part's own 101, 105 or 110. Here is what each became:

| Folder | Old number → number now |
| --- | --- |
| `docs/notes` | 102 → 810, 103 → 215, 104 → 511, 106 → 520, 107 → 811, 108 → 710, 109 → 521, 111 → 224, 112 → 720, 113 → 250, 114 → 223, 115 → 260, 116 → 251, 117 → 320, 118 → 911, 119 → 910, 120 → 330, 121 → 620, 122 → 621, 123 → 721, 124 → 722, 125 → 321, 126 → 723, 127 → 724, 128 → 313, 129 → 630, 130 → 411, 131 (the company's hooks) → 820, 132 → 610, 133 → 821, 134 → 242, 135 → 631, 136 → 920, 137 → 822, 138 → 930, 139 → 611 |
| `parts/agents/docs/notes` | 101 to 103, 117 and 118 → 210, 104 to 109 → 211, 110 to 113 → 212, 114 to 116 → 213, 201 → 240, 202 → 222, 203 → 252, 204 → 231, 205 → 230, 206 → 241, 207 → 270, 208 → 221, 401 → 220, 901 → 214 |
| `parts/teams/docs/notes` | 101 → 310, 201 → 311, 901 → 312 |
| `parts/jira/docs/notes` | 101 → 410, 102 → 420 |
| `parts/repos/docs/notes` | 101 → 510 |
| `parts/pull-requests/docs/notes` | 101 → 530, 201 → 531 |
