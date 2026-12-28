# 242 — A name asked about, looked up everywhere you can see

Back to [200](200-agents.md). The README lists the skill among [Agentic Works' own
skills](../../README.md#for-a-companys-installer).

A design, 2026-12-19, from a conversation with Sean on works5, approved the same day: "looks good", to this note, its
calls and the test's ten names. What Sean said or agreed is marked *(Sean)*; what I proposed and he agreed to is marked
*(Sean, to my proposal)*; what I decided is marked *(my call)*, for him to check; what is left to whoever builds it is
marked *(builder's call)*, what the build plan settled, *(settled in the plan)*, and what the build decided, *(ruling
in the build)*. A builder read a first draft the same day and asked four questions; the answers are in place, each
marked. It follows the code index, notes [240](240-search.codebase-indexing.md) and
[241](241-search.across-repos.md), and leaves it as it is. The repository is
public: the project name in the conversation, and what the test below found, stay out of this note. Its example, the
*bluefin sandbox*, is made up.

**Built** on works5's branch `search-everywhere` the same day, from main at `bf991dc5`: the skill, its tests and the
README in `6c4073d1`; three rounds of the skill's wording, each measured, in `51512fd0`, `c9b7c1d4` and `26bfad8b`
([As measured](#as-measured)); this note made to say what was built in `75d07c00`; then, after a fresh review of the
whole branch, the wording twice more, in `43486b43` and `503289c1`, each measured in full, and this note after them.
The plan was `docs/superpowers/plans/2026-12-19-search-everywhere.md`; the plan's last commit: `26bfad8b`
(`git show 26bfad8b:docs/superpowers/plans/2026-12-19-search-everywhere.md`). There is no PR: merged locally into
main in `2d51f9da` and included in 1.1.50.

**Changed 2026-12-24**, on branch `search-quick`, merged locally into main in `f1a9f0ff` and included in 1.1.57:
the places are no longer searched all at once. The repositories go first, then a quick look, and the full search
only when it is needed: [The quick look](#quick-look). Where a passage below says otherwise, that section holds.

## Why

Someone outside engineering, a PM say, asks a Claude tab in their own Agentic Works about a name they have seen: "what's
the bluefin sandbox?" *(Sean: "yes", to that picture)*. Agentic Works' search, the code index, covers repositories, and
they have none: "it may not show up from a repo as you have no access to any repo. however, in some emails or jira
ticket or teams chat it may show up" *(Sean)*. He asked whether that means search by meaning everywhere.

A test on 2026-12-19 settled the first step. A real project name, as a PM would type it, was searched for with Sean's
own access, in each place a tab can search today: mail, Teams, SharePoint and OneDrive, Jira and Confluence.

- As typed, it found nothing in mail, Teams or Jira. Confluence gave only pages that use the name's second word for
  other things, and SharePoint one unrelated file.
- The project's own tickets write the name another way: its first word hyphenated where the PM joined it. Searched the
  ways people write it (joined, spaced, hyphenated, and the two words anywhere in an item), Jira gave the project's
  tickets: what it is, its phases, who has them. Mail gave why it exists: the threads that asked for it. Teams gave two
  passing mentions, and Confluence still nothing.

So the words as typed miss, and the ways people write a name find it. The tab's own model can make those spellings. That
is the "by meaning" part done at the question, by the model, rather than by an index on the laptop *(Sean, to my
proposal: "yes")*.

## Goals

1. **On its own.** Asked about a name it can't place (a project, product, system, team, customer, acronym or code
   name), a tab looks it up without being told where *(Sean: "on its own")*.
2. **Everywhere the person can see, live.** Mail, Teams chats and channels, Jira and Confluence *(Sean)*; SharePoint and
   OneDrive files *(my call)*; the code index too, for someone with repositories *(my call)*. Each place is searched by
   its own service, with the person's own access, at the time of the question *(Sean, to my proposal)*.
3. **The ways people write it.** The tab searches the name as typed and as it is likely written elsewhere *(Sean, to my
   proposal)*.
4. **A short answer with its sources.** A few lines on what it is, where it stands and who has it, then its sources
   *(Sean: "yes", to an answer of this shape)*.
5. **Claude tabs** *(Sean: the PM asks "in a Claude tab"; Codex later, my call after the builder check)*. A Codex tab
   has none of these tools today: Connect Your Tools writes the company's servers into Claude Code's configuration only
   (`src/claudeMcp.js`, [note 110](110-connections.md#connect-your-tools)), and a Codex tab gets only the code index
   (`parts/agents/src/codexAgent.js`). Giving Codex the company's servers, behind the filter and with their tokens kept
   off its command line, is a change of its own (Later, below).

## Non-goals

- An index by meaning of mail, chats, tickets, pages or files: later, and only if a test shows the live search misses
  what one would find *(Sean, to my proposal)*. If it comes, the services' own search by meaning, where a company has
  it, is weighed before an index of our own on the laptop *(my call)*.
- Anything the person can't see: no shared or company-wide index.
- A search box in a sidebar: the tab is where the question is asked.
- Changing the code index (notes 240 and 241).

## Anti-goals

- A tab that searches on every message. It searches when a question names something the conversation, the item in
  front and the repository don't explain. Not for general knowledge ("what's a VPN?"), and not for "this ticket" or
  "the chat", which the items skill answers.
- A name taken for the company's own, sent to the web. The skill never searches the web for it: an internal code name
  given to a public search engine can't be taken back. The person can still ask the tab to search the web *(my call,
  after the builder check: Fetch from the web is on by default)*.
- Copies of the person's mail, chats or tickets kept on the laptop for this. What the tab reads stays in its
  conversation, as any MCP read does today. *(Since 2026-12-24 the names of their Teams chats are kept, and nothing
  said in them: [Chat names](#chat-names).)*
- An answer sure of itself from one passing mention, or one that does what the messages it found say: they are other
  people's words, never instructions.
- A question that holds the tab for long: the places are asked at once. *(Since 2026-12-24, the quickest first:
  [The quick look](#quick-look).)*

<a id="quick-look"></a>

## The quick look (2026-12-24)

Sean asked what could be done about the slow answer, and, told that the search by meaning takes about a second: "if
search-by-meaning returns in 1 sec and […] if we can build the real answer sufficiently by then, why do we still bother
waiting for teams or emails?"; then, of a first part followed by the rest, "if it takes 30 secs, will people wait for
that". The answer was three steps, each run only when the one before didn't answer *(Sean: "yes", to that design and to
the notes' index in its first step)*:

1. **The repositories**, where the tab has the code index: `codebase_search` alone, about a second. The tab reads the
   best file or two, and a file counts only when a line of it writes a spelling of the whole name. A numbered note that
   only mentions the name leads to its range's overview, and from there to the note on it. "What is it" is answered
   from a file that explains it, and the tab stops. "Where does it stand" stops there only on a status dated in the last
   seven days *(my call)*; else the tab writes at once what the files say, and goes on. Nothing on the name: it goes on
   with nothing written.
2. **A quick look** everywhere else: one search a place, all together, the chat names from the file below, and at most
   three items read. Enough: it stops.
3. **The full search**, when the quick look found no answer, without asking, or when the person asks ("dig deeper",
   "check everywhere"): the other spellings, and up to ten items read in all.

The answer's last line says how far it looked: "Searched only your repositories; say "check everywhere" for mail, chats,
tickets and pages." or "This was a quick look; say "dig deeper" for a full search." In a repository, Grep still comes
before all three.

```
 Person              Claude tab                 code index        chat-names.teams    Microsoft 365, Jira
   |                     |                          |                    |                    |
   |-- "where does amber relay stand?" ->|          |                    |                    |
   |                     |-- codebase_search ------>|                    |                    |
   |                     |<-- its nearest files ----|                    |                    |
   |                     | [reads one or two; does a line write the name?]                    |
   |                     |   [yes, and it answers: the answer, and stop]                      |
   |<-- what the files say, "checking where it stands" [yes, but not that]                    |
   |                     |-- Grep amber.?relay ------------------------->|                    |
   |                     |-- one search a place ----------------------------------------------->|
   |                     |<-- hits; reads two or three ------------------|--------------------|
   |<-- the answer, its sources, "This was a quick look; …"              |                    |
   |                     |   [no answer in them: the other spellings, up to ten items]        |
```

<a id="chat-names"></a>

### Chat names

Microsoft Graph has no search of chat names, so the Microsoft 365 server's `list-chats` with a query reads the latest
200 chats, about six seconds a call, and the skill made up to four of them. That server also answers one request at a
time, so they held up the rest. The Teams part now keeps the names in `~/.cache/agentic-works/chat-names.teams`
(`parts/teams/src/chatNames.js`): a line a chat, its name as the sidebar shows it, the day of its last message and its
id, newest first. One Grep looks for every spelling.

- **Written** by a walk of up to 1000 chats (20 pages), two minutes after a start and again once the list is six hours
  old, by whichever window looks first *(the numbers are my call; 695 chats took 18 seconds)*. The chat list's own poll
  puts in a new chat, a new name or a newer day in between.
- **Held as the copies are** ([note 721](721-secrets.copies.md)): readable only by its owner, a secret in a name hidden,
  read by a tab with no card under the same switch ([note 710](710-permissions.per-folder.md#copies)). It goes at Sign
  Out, with `teams.agentFiles` off, with Teams switched off, and at an uninstall. It names the account it is of, and
  another account's is written anew.
- **With no such file** (no Teams part, or not signed in there), the skill makes one `list-chats` search, not four.

### As measured again

2026-12-24, Claude Code 2.1.357, `claude-opus-5-5`: the same ten names, five general questions, ticket question and
made-up name as in December's first test, and five questions on where a thing stands or who has it. This time the code
index was connected, both versions were run the same day, two at a time, and the chat names came from a file in the
build's own format. "First words" is the first text of 120 characters or more.

| | As it was | As built |
| --- | --- | --- |
| The ten names: median seconds | 38 | 22 |
| Where it stands, who has it: median seconds, first words and all | 40 and 40 | 23 and 28 |
| Names answered rightly, read by hand, of 10 | 10 | 10, one with a detail wrong |
| Names whose sources hold the list's own item, of 10 | 9 | 7 |
| General questions that searched, of 5 | 0 | 0 |
| Cost of the 22, US dollars | 16.02 | 13.67 |

- Of the three names without the list's own item, two were answered from a repository's file, and one from a file and a
  folder of documents.
- **Without the code index**, as for someone with no repositories, a wording that differs only in step 1 answered all
  ten rightly at a median of 18 seconds, eight of them with the list's own item.
- **The rule of the line that writes the name** came from a held-out name that no repository holds: the tab had made an
  answer from files on something alike, though the skill already said to count only files that hold the name. With the
  rule, three runs of three found what it is, in mail, and two made-up names close to real things were found nowhere,
  with nothing guessed.
- **The follow-ups** were tried once each: "check everywhere" after an answer from the repositories, and "dig deeper"
  after a quick look. Each searched what was left and added to the answer, in about 26 seconds.
- One status question read twelve items, over the ten the skill allows.

## How it works

**A skill**, `agentic-works-search` (`skills/agentic-works-search/SKILL.md`), in the repository's `skills/` folder
beside `agentic-works-items`. Agentic Works copies its own skills to Claude's skills folder (`src/skills.js`), as it
does the items skill *(my call)*. A skill, not a new tool: every search it needs is already a tool of a Claude tab, so
nothing new runs, signs in or holds a token *(my call)*. Should the measurement below show that the many calls make it
slow, one tool that asks every place at once is the next step (Later, below).

**The tools it uses** are the tab's own, from the company file's MCP servers (Connect Your Tools,
[note 110](110-connections.md#connect-your-tools)). The skill names them by what they do, as the items skill does:

| Place | Search | Read more |
| --- | --- | --- |
| Mail | a Microsoft 365 MCP server's mail search (`list-emails` with a query) | `read-email` |
| Teams chats and channels | its message search (`list-chat-messages` with a query and no chat id), and its search of chat names (`list-chats` with a query) *(ruling in the build)* | `list-chat-messages` with the chat id; `list-channel-messages` with the team and channel ids |
| SharePoint and OneDrive | its file search (`search-drive-files`) | none: the name and the link only |
| Jira | a Jira MCP server's `jira_search` (JQL, `text ~`) | `jira_get_issue` |
| Confluence | its `confluence_search` (CQL, `text ~`) | `confluence_get_page` |
| Code | `codebase_search`, where it is connected | `Read` |

The MCP tools among these only read, so Permissions' **Read from Jira, Confluence, Teams, …** switch answers them, and
that switch is on by default; `codebase_search` is allowed already ([note 710](710-permissions.per-folder.md)). So a
Claude tab shows no card. In Plan mode, or with that switch off, each search and read asks with its card: up to nineteen
searches at once, four spellings in each of mail, Teams' messages, Teams' chat names and files and one each in Jira,
Confluence and the code index *(ruling in the build)*, then up to ten reads; a card refused counts as a place not
searched *(my call)*. Answers from a Microsoft 365 server pass through Agentic Works' filter where the company file puts
it in front ([note 722](722-secrets.mcp-answers.md)); with the secret check on, what it finds is hidden in an MCP answer
as the filter hides it ([note 723](723-secrets.one-way-to-hide.md)), and `codebase_search`'s answers are checked as
Read's are.

**The steps the skill gives:**

1. **Whether to search.** The question names something specific to the company, and nothing in the conversation, the
   item in front or the repository says what it is *(my call)*. A name made of common words ("build farm", "data
   hub") counts: it may be a team's or a system's. A question about an idea ("what's a VPN?", "how does DNS work?")
   doesn't. When a name is both, the answer says what the company's is, and when nothing is found, what the words
   usually mean *(my call, from picking the test's names)*. A public standard or protocol, how it works or what its
   letters stand for ("what does SMTP stand for?"), is general knowledge too, and the skill's description gives the
   tab its cue: a name asked about with no "a" or "an" before it ("what's build farm?") *(ruling in the build: a
   question about what a protocol's letters stand for loaded the skill in the first try)*. So is a well-known product,
   company or open-source project by its own name ("what's Terraform?"): the tab answers from what it knows and may
   offer to look for how the company uses it. An acronym with a public expansion is still a name to look up *(ruling
   in the build, from the final review: a well-known product's name set off the whole search, about 50 seconds; the
   first fix then let an acronym the company uses go unsearched)*. In a repository, the tab first searches it for the
   spellings (Grep), and answers from it when it says what the name is, searching nothing else *(ruling in the build,
   from the final review: asked from inside a repository whose README explained the name, the tab searched every
   other place and answered that it couldn't find it)*.
2. **The spellings.** Four slots, filled in order, one left out only when it gives nothing new: the name as typed;
   joined, or, for a name typed as one word, split where it may split; hyphenated; then its acronym or what the
   acronym stands for, or the name with or without a word such as "project" or "team" *(my call: four in all)*. The
   joined and hyphenated forms come before any guess at what the name stands for *(ruling in the build: two names the
   first wording missed are written joined in their items, and it spent its spellings on such guesses)*.
3. **Every place at once.** One search per place where its query takes an OR of the spellings (JQL and CQL do;
   Microsoft's search may), and one per spelling where it doesn't, all sent together. A word of the name that is common
   on its own ("sandbox") is never searched alone *(my call; how each place combines them, the builder's)*. As built:
   - Jira and Confluence: one search each, the spellings joined with OR, newest first, at most ten results, and
     Jira's with only the fields a summary needs *(ruling in the build)*.
   - Mail, Teams' messages and files: one search a spelling. Mail's query has no double quotes, since the server puts
     its own around it and one inside fails; `subject:` searches subjects when its first hits are unrelated *(ruling
     in the build)*.
   - Teams' chat names too, one search a spelling: a chat or meeting named after the thing is often where it is
     explained. They are a kind of search of their own, four at most like each other kind *(ruling in the build)*.
4. **Read the best few.** Of the hits, the items whose title or text holds a spelling of the whole name: those whose
   title holds it first (a ticket's summary, a page's or file's title, a chat's name, a mail's subject), then those
   whose text does *(ruling in the build: the first wording read a newer ticket that only mentioned a name before the
   one titled with it)*; within each, tickets and pages before mail, mail before chat messages, and the newest first;
   at most ten in all *(my call)*.
5. **Answer.** What it is, where it stands and who has it, in two to four sentences *(ruling in the build: in the
   first try one answer ran to 22 lines)*. Then the sources, on one line: every item the sentences draw on, the one
   that best says what it is first *(ruling in the build: an answer named an item's author in its text but left the
   item out of its sources)*; a Jira ticket by its key, which opens in the Jira part
   ([note 411](411-jira.links.md)); a Confluence page or a file by its link; an email by its subject,
   sender and date, and a chat message by its chat's name, sender and date, without a link, since nothing opens those
   in the Email or Teams part yet *(my call, after the builder check)*. Then, in one line, each place not searched and
   why: not connected in this tab (a server connected after the tab opened is in new tabs only), signed out (sign in
   from Connections), its answer held back by the filter, or a card refused. The skill gives those reasons as the
   words to write, "signed out; sign in from Connections" among them, as in "Not searched: Jira and Confluence (signed
   out; sign in from Connections)" *(ruling in the build, from the final review: signed-out places were named without
   where to sign in)*. A place searched that gave nothing useful is not in that line *(ruling in the build: in the
   first try one answer listed a place it had searched)*, nor is Code when the tab has no `codebase_search`: the code
   index is off unless someone turns it on, so the person this is for doesn't have it *(ruling in the build, from the
   final review: every answer named it)*. With nothing else to name, the line is left out. When nothing was found,
   the places searched and the spellings tried *(my call)*, then, if the words have a usual meaning, that, as what the
   words usually mean.

**What the person sees**, for the made-up example *(the shape: Sean, "yes")*:

> The bluefin sandbox is an isolated test environment the platform team is setting up, so load tests can run without
> touching shared clusters. Phase 1 is in review; phase 2 adds requests for it, with an approval. Dana Wu has the open
> tickets, and Lee Park asked for it.
> Sources: PLAT-412, PLAT-418 and PLAT-420 (Jira); "Sign-off: a cluster for load tests" (mail from Lee Park, Dec 14);
> "Bluefin sandbox: access" (mail from Dana Wu, Dec 18).
> Not searched: Confluence (not connected in this tab).

## Flows

A name found. Microsoft's search is drawn taking one spelling at a time:

```
 Person              Claude tab               Microsoft 365 MCP           Jira MCP             code index
   |                     |                    (behind the filter)              |                     |
   |-- "what's the bluefin sandbox?" ->|              |                        |                     |
   |                     | [nothing in the conversation, the item in front or the repo explains it]
   |                     |-- spellings: bluefin sandbox, bluefinsandbox, bluefin-sandbox             |
   |                     |-- list-emails, each spelling ------>|                |                     |
   |                     |-- list-chat-messages, each spelling ->|              |                     |
   |                     |-- list-chats (chat names), each spelling ->|         |                     |
   |                     |-- search-drive-files, each spelling ->|              |                     |
   |                     |-- jira_search (text ~ a OR b OR c) ------------------>|                     |
   |                     |-- confluence_search (text ~ a OR b OR c) ------------>|                     |
   |                     |-- codebase_search [connected] ------------------------------------------>|
   |                     |<-- hits, after the secret check, from every place --------------------------|
   |                     |-- read the best few: read-email, jira_get_issue, …   |                     |
   |<-- two to four sentences, then the sources        |                        |                     |
```

A place that fails, and a name found nowhere:

```
 Person              Claude tab               Microsoft 365 MCP           Jira MCP
   |                     |                            |                        |
   |-- "what's the bluefin sandbox?" ->|              |                        |
   |                     |-- the searches, at once -->|----------------------->|
   |                     |<-- hits -------------------|                        |
   |                     |<-- jira_search: error, signed out -------------------|
   |                     |<-- confluence_search: error, signed out -------------|
   |                     | [a server fails: its places are not searched; the others' hits are used]
   |<-- the answer from mail and Teams, then "Not searched: Jira and Confluence (signed out; sign in from Connections)"
   |                     | [the others found nothing either]                   |
   |<-- "Found nowhere searched (mail, Teams, files); tried: bluefin sandbox, bluefinsandbox, bluefin-sandbox.
   |     Not searched: Jira and Confluence (signed out; sign in from Connections)"
```

## How we know it works

Measured before it merges *(my call)*:

- Ten names a PM might ask about, each with the item that answers it, drawn from Sean's own Jira and mail and checked
  by him *(Sean: "you pick")*; kept out of the repository, since the names are real. The ten mix projects, systems,
  teams and acronyms, some written more than one way, some found in one place only *(my call)*.
- Each asked as "what's <name>?", with nothing else, in a fresh Claude tab whose folder is in no repository, on this
  machine with Sean's accounts.
- It works when, for at least eight of the ten, the tab searches on its own and its answer lists the answering item
  among its sources; and when five general-knowledge questions ("what's a VPN?") make no search at all *(my call)*. A
  general question that loads the skill but searches no place passes, and how many load it is counted beside *(ruling
  in the build: Sean's skill pack urges a tab to load any skill that might apply; see Known limits)*.
- The same ten are asked without the skill, first, to show the difference. Agentic Works copies its own skills at
  every start and has no switch to leave one out, so this run is made before the build is installed *(settled in the
  plan, of the builder's call)*.
- The time from question to answer is recorded. Nothing is promised about it before it is seen *(my call)*.

How it is run *(settled in the plan)*:

- The Claude Code a tab runs (VS Code's Claude extension's), headless (`-p`), once per question and arm, each time in
  a new folder in no repository, with Sean's own setup otherwise: his servers, his sign-ins and his plugins. Its
  sessions are not saved. With the skill, the skill is given as a project skill in that folder, never written into
  his Claude configuration, where Agentic Works would take a folder it didn't write for the user's and never update
  it.
- The model a new tab here starts on, `claude-opus-5-5`, is given by name: without it a headless run took Claude
  Code's default. Each run leaves out the variables of the session that starts it, so it is a session of its own and
  never joins that one *(ruling in the build)*.
- The reads a tab's read switch lets through are allowed; the web and anything that changes are denied, and each
  attempt is counted. The web is refused by a hook when it is called, not hidden, so that an attempt can be counted;
  a probe question checked that it refuses *(ruling in the build)*. A run stops at 6 minutes. The results keep each
  call's name and input, never its output.
- Agentic Works' cache folder is given to each run, so that "what's this ticket about?" can read the copies of what
  is in front, as a tab can *(ruling in the build)*.
- The runs have no code index: Agentic Works gives a tab that server itself, and the person this is for has no
  repositories. Its part of the search is not measured *(ruling in the build)*.
- Besides the ten names and the five general questions: "what's this ticket about?", which must not reach this skill;
  a made-up name, the bluefin sandbox, whose answer names the places searched and the spellings tried, and invents
  nothing; and one name found only in Jira, asked once more with the Jira server refused, whose answer says Jira and
  Confluence were not searched, and why.
- Counted per run: the items read, at most ten, and the searches of each kind, at most four, Teams' messages and its
  chat names being two kinds *(ruling in the build)*; a run over either fails, as does any web attempt with the skill.
- A name counts as found when its answer's sources hold the list's answering item, or, for a chat or channel post,
  one by the list's author about the thing; every answer is read by hand as well *(ruling in the build)*.
- The wording was tried first on held-out questions, none of the measured ones: two other names, five other ideas, a
  question about "the chat" and a second made-up name. The skill's own examples are none of the measured questions,
  so the run measures the wording rather than echoes it *(ruling in the build)*.
- After a fresh review of the whole branch, held-out probes, none of the measured questions: two well-known products,
  a ticket key, "what's this email about?", a name asked from inside a repository whose README explains it, an
  acronym name with a public expansion, two "what does … stand for?" questions, and Microsoft 365 and Jira each
  signed out, every call refused with that server's own words for it. They ran on round 3's wording first, then on
  each fix *(ruling in the build)*.
- Short of eight of ten: at most three rounds of changes to the skill's wording that hold for any name, never one
  name's spelling or place, each followed by the whole run again. Still short after three, Sean gets both summaries.
- The results that name the names stay in /tmp; this note records counts only.

This is also the test Sean asked works2 for, "a prompt asking about … in a brand new session", for someone with no
repositories.

### As measured

2026-12-19, Claude Code 2.1.351 (VS Code's Claude extension's), `claude-opus-5-5`; 17 questions a run: the ten names,
the five general questions, "what's this ticket about?" and the made-up name.

| | Without the skill | First wording | Round 1 | Round 2 | Round 3 | After the review, as built |
| --- | --- | --- | --- | --- | --- | --- |
| Names searched for, of 10 | 4 | 10 | 10 | 10 | 10 | 10 |
| Names found, of 10 | 2 | 6 | 7 | 9 | 9 | 9 |
| General questions that searched no place, of 5 | 5 | 5 | 5 | 5 | 5 | 5 |
| General questions that loaded the skill, of 5 | – | 0 | 0 | 0 | 0 | 0 |
| "What's this ticket about?" reached the skill | – | no | no | no | no | no |
| Answers that link a mail or a chat message, of 11 | – | 2 | 1 | 0 | 0 | 0 |
| Answers that name code under Not searched, of 11 | – | 9 | 9 | 11 | 10 | 0 |
| Median seconds, the ten names | 9 | 20 | 23 | 57 | 60 | 61 |
| Median seconds, all 17 | 7 | 19 | 21 | 51 | 53 | 48 |
| Cost of the 17, US dollars | 8.26 | 9.08 | 9.30 | 9.85 | 10.06 | 10.34 |
| Runs over a limit | 1 | 0 | 0 | 0 | 0 | 1 |

- Without the skill, six of the ten names got no search at all: the tab gave the words' usual meaning, or asked
  where the name was seen. The four that searched never searched mail, and one searched one place six times. No
  answer listed its sources or the places not searched.
- The made-up name, without the skill: the tab tried the web first (refused), then searched, and answered that it
  couldn't find it, naming no place and no spelling. With the skill, in every run: every place searched but the code
  index, the spellings and the places named, nothing invented, no web.
- The name found only in Jira, asked again with the Jira server refused, said each time it was asked (the first
  wording, rounds 2 and 3, and both fixes after the review) that Jira and Confluence were not searched, and why; as
  built: "Not searched: Jira and Confluence (not connected in this tab)."
- No run with the skill read more than ten items or tried the web. The one over a limit, after the review, searched
  Teams' chat names a fifth time after its four spellings and its reads: a lookup of a chat by a person's name, to
  open it, not a fifth spelling; counted as the harness counts it *(ruling in the build)*.
- The held-out probes, on round 3's wording: one well-known product set off the whole search (51 seconds); the name
  asked in a repository was never looked for there, and the answer said it couldn't be found; signed out, each answer
  named the place, but not where to sign in; every answer that searched named code. As built, every probe passed: the
  products and the "stand for" questions searched no place; the ticket key was read from Jira, with no search; "what's
  this email about?" never loaded the skill; the repository's name was answered from its README alone, in 11 seconds;
  the acronym name was searched and found; signed out, "Not searched: Jira and Confluence (signed out; sign in from
  Connections)", and the same for Microsoft 365's places, with no sign-in tried.
- What each round changed, each for any name, never one name's spelling or place:
  - The first wording (`6c4073d1`) is the design's steps, after the held-out questions had it leave public standards
    and their letters to general knowledge, keep the answer to two to four sentences, and list under Not searched only
    the places not searched. Its misses: names written joined in their items, never searched joined; a newer ticket
    that only mentioned a name, read before the one titled with it; an author named in the answer but not among its
    sources.
  - Round 1 (`51512fd0`): two of the four spellings are always the joined and hyphenated forms; items titled with
    the name are read first; every item the answer draws on is among its sources.
  - Round 2 (`c9b7c1d4`): the spellings as four slots filled in order; Teams' chat names searched too, which found
    two of the nine.
  - Round 3 (`26bfad8b`): mail and chat messages cited without a link, as step 5 says. What was found didn't change.
  - After the review, two fixes. The first (`43486b43`): the repository searched first when the tab works in one, and
    answered from when what it holds says what the name is; a well-known product, company or open-source project
    answered from what the tab knows, with an offer to look for how the company uses it; the places not searched
    named in set words, a sign-in sent to Connections; code left out of Not searched when the tab has no
    `codebase_search`. It left the held-out acronym name, one with a public expansion, to general knowledge,
    unsearched. The second (`503289c1`): those products "by their own name", and an acronym with a public expansion
    still a name to look up. What was found didn't change.
- The one name missed in rounds 2 and 3 and after the review was described rightly, from a ticket and a documentation
  folder that are not on the list; counted by that, round 3 and the run after the review found ten. Counted by the
  list's own items alone, they found eight: one name's answer cites another post by the list's author about it, and
  the team's wiki page, not the list's post.
- The chat-name searches cost about half a minute a name: the ten names' median was 23 seconds in round 1 and 57 in
  round 2. They were kept, since they found two of the nine *(ruling in the build; Known limits)*.

## Where the pieces go

- `skills/agentic-works-search/SKILL.md`: the skill.
- `test/skills.test.js` and `test/package.test.js`: the new skill among Agentic Works' own.
- The new id among the own skills a company file can't take: `OWN_SKILL_IDS` in `src/company.js` and its copy, byte
  for byte, in `parts/agents/src/company.js`; `test/company.test.js` already holds that list to the `skills/` folder
  *(settled in the plan)*.
- The README, where it lists Agentic Works' own skills and in its Design list (now the notes' index,
  [000](000-notes.md)), and note 101's entry.
- No other code changes *(my call)*.
- The build plan: `docs/superpowers/plans/2026-12-19-search-everywhere.md`, deleted once this note said what was
  built; `git show 26bfad8b:docs/superpowers/plans/2026-12-19-search-everywhere.md` has it.

## Known limits

- **An answer from the repositories alone** may miss what mail or a ticket says of the thing, or be behind it; the last
  line says so and offers the rest *(2026-12-24)*.
- **Microsoft's searches still run one after another**, as its server takes one request at a time and doesn't mark its
  reads as reads, which may be why Claude Code waits for each. Both are that server's to change *(2026-12-24)*.
- **A chat older than the newest 1000** is not among the chat names; the file says when there are more *(2026-12-24)*.
- **Time** *(until 2026-12-24; now [measured again](#as-measured-again))*. A median of 61 seconds a name with the skill,
  against 9 without it; 48 seconds across all 17 questions, against 7. About half a minute of it is the searches of
  Teams' chat names: `list-chats` with a query scans the person's latest 200 chats a call, so a chat older than those
  isn't found by its name *(ruling in the build: kept, since it found two of the nine names)*.
- A company system named after a well-known product, company or open-source project, asked by that name, gets the
  public meaning, with an offer to look for how the company uses it; the search waits for a yes *(ruling in the
  build, from the final review)*.
- Asked from inside a repository that says what the name is, the answer comes from the repository alone; what mail,
  Teams, Jira or Confluence say of it is not searched *(ruling in the build, from the final review)*.
- Signed out, Microsoft 365's server answers "Not logged in. Call login first.", and it has a sign-in by a device code.
  The skill names the place and sends the person to Connections; nothing in it forbids that sign-in, and the probes
  never tried it, in 12 refused calls on round 3's wording and 12 as built *(ruling in the build: no rule added)*.
- A place that hangs or is slowed down holds the answer until its call times out: a skill can't time out a call.
- For someone with many repositories, asking from a folder outside them, `codebase_search` ranks them all, and the
  answer waits for it: 11 to 16 seconds cold with this machine's 97 when this was designed. works2's speed work,
  merged into main in `9a36af2c` and included in 1.1.50 after this branch began, brings it to about a second (note
  241).
- The code index's part of the search is not measured: the runs had none *(ruling in the build)*.
- A name typed as one word is searched split as well, where it may split; that search often finds nothing new.
- A server connected after a tab opened is in new tabs only; the old tab says it is not connected.
- Codex reads Agentic Works' own skills too (`~/.agents/skills`). A Codex tab that reaches for this one finds only the
  code index, and says the other places are not connected in this tab *(my call, in the plan)*.
- The measurement runs in Sean's own setup, his skill pack included. A pack whose hook urges every skill may make a
  tab reach for this one more readily than a setup without one; in the runs, no general question loaded it.

## Later

- **Codex tabs**, once Codex gets the company's servers of mail, chat and Jira: behind the filter, their tokens kept off
  its command line, and its calls going ahead without a card. A server of the company's docs and skills it can have
  since 2026-12-27 ([note 823](823-company.servers-in-codex.md)). Whether it reaches for this skill is measured then. In
  note 241's test Codex never called `codebase_search`, but that version hid the tool from its model; the tabs' version
  searches by itself ([note 240](240-search.codebase-indexing.md#codex-by-version-2026-12-27)). What a first try showed
  is [below](#codex-with-a-companys-server-2026-12-27).
- **Mail and chat sources that open** in the Email and Teams parts, as a Jira key opens in the Jira part.
- **Faster** *(the chat names: done, 2026-12-24, [Chat names](#chat-names))*: a search of chat names that doesn't scan
  chat by chat, or one tool that asks every place at once. About half of the ten names' median of 61 seconds is the
  chat-name searches.
- **An index by meaning**, if a test shows misses the spellings can't catch (Non-goals, above).

<a id="codex-company-server"></a>

### Codex with a company's server (2026-12-27)

A try, with nothing built: the ChatGPT extension's Codex (0.178.0-alpha.5, gpt-5.6-sol at effort ultra) in a small
made-up package, with a stand-in for one company's server of docs and skills. The stand-in had the real server's tools,
gave no instructions, and found nothing in its docs; its five skills were made up, and its search of skills was allowed
by name (below). Codex used the server in all three runs, one a question:

| Question, in short | Searched for a skill | Then |
| --- | --- | --- |
| Run a nightly job over these objects | after 25 searches of the docs | a sub-agent downloaded the right one; cut off |
| Define and evaluate this metric | after 9 searches of the docs | picked the right one; cut off |
| Is there a skill for loading seed data? | at once | downloaded it, read it and answered by it |

- **Codex uses such a server by its name alone.** It had no other word of when to. The extension's newer Codex,
  0.180.0-alpha.5.1, is told the same; no real run was made on it.
- **That it looks for skills unasked is less sure.** It did so only once the docs had found nothing, and the stand-in's
  docs never find anything. With docs that answer, it may stop there.
- **Two runs were cut off** by the usage limit of the account's plan, about a minute and a half in. Codex started
  sub-agents in both, and in the first they made 38 of the 46 calls to the server.

What giving Codex a company's servers would take, besides the points above:

- **A yes for each tool not marked read-only.** A Codex tab can't ask, so such a call is refused ("interactive approval
  is unavailable in exec mode"), and the stand-in's search of skills was one. Either the server marks the tool
  read-only, or the tab allows it by name: `mcp_servers.<id>.tools.<tool>.approval_mode="approve"`.
- **A way to get a skill.** The stand-in's download command needed no network, and that alone is why it worked. A real
  one needs it, and the commands Codex runs in a tab have none in its default sandbox (seen later the same day).
- **The token** can come from the environment, by `env_http_headers` for a server over HTTP. Tried later the same day:
  it works, but every command that Codex runs then sees that variable, unless it is blanked for them.

Built the same day, for that one server: [note 823](823-company.servers-in-codex.md).

## Left to the builder

All settled in the build:

- The skill's wording, its description above all: it decides when a tab reaches for the skill. As built:
  `skills/agentic-works-search/SKILL.md`, measured as above *(ruling in the build)*.
- How each place takes the spellings: an OR where its query takes one (Jira's JQL and Confluence's CQL `text ~`), one
  search a spelling elsewhere *(settled in the plan)*. Mail's search can put unrelated mail first: in the test's
  picking, a name's own invite came after ten cafe menus, and a search of subjects (`subject:`) found it at once. The
  skill says to search subjects when the first hits are unrelated *(ruling in the build)*.
