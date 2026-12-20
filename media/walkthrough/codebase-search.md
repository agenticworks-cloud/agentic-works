# Search your code by meaning

Codebase search gives Claude and Codex tabs a `codebase_search` tool. It searches every repository in the Repos
sidebar's workspaces, and the window's own folders: a tab gets its own repository's files first, then the best of the
others, each with its repository's name.

It is **off** unless you turn it on.

- **Turn On Codebase Search** turns it on for this machine. Indexing starts by itself, in the background: the
  repositories you use most first, on one core at the lowest priority, and not while on battery. Under a tab, the
  **index** button shows how far it has got, and its panel pauses indexing and resumes it. It needs Python 3.8 or
  newer; you're told if none is found.
- **A workspace or a copy** can be left out from the Repos part's tabs: a workspace's under the gear on its line, a
  copy's under Search in its repo's tab. Nothing is written into the repository.
- **Search by meaning** needs a one-time download of about 300 MB: run **Agents: Install Codebase Search by Meaning**
  once codebase search is on. Until then it searches by keywords.
- **Not Now** leaves it off: nothing is indexed. You can turn it on later with **Agents: Toggle Codebase Search**.

Indexes are kept in `~/.cache/codebase-index/`.
