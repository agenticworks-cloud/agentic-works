"""Codebase search across repositories (note 241, What a search returns): a tab's own repository answers first, then
the best of the others, each by name. Standard library only; the service's texts and indexes come in by arguments."""
import os
from collections import namedtuple

import service
from indexer import Ignore, base_dir
from scope import branch, recency

OTHERS = 3                  # the other repositories' lines after a repository's own
SOME = 20                   # the labels named when a repository asked for is not found
_Folder = namedtuple('_Folder', 'real name')

NOT_INDEXED = ('Your folder, %s, is not indexed: it is in no workspace the Repos sidebar lists, nor a window\'s '
               'folder.')
OFF_COPY = "Search is off for this copy (%s): it was turned off in its repo's tab or a tab's footer."
OFF_IGNORE = "Search is off for this repository: its .codebaseignore is '*'."
NOTHING = 'Nothing matched. Try other words, or grep for a name.'


def _key(e):
    return e.path if e.kind == 'folder' else e.key


def _two(key):
    """owner/name from a repository's key, '' for one with no origin (a path)."""
    return '' if key.startswith('/') else '/'.join(key.rstrip('/').split('/')[-2:])


def label(entry, world):
    """The repository's name; owner/name when another repository has that name; the copy's path when it has no origin
    and shares its name."""
    rival = any(_key(e) != _key(entry) and e.name == entry.name for e in world.copies.values())
    if not rival:
        return entry.name
    return _two(_key(entry)) or entry.path


def chosen(world, own, index):
    """key -> Entry: the own copy for its repository; for another, its copy that is on and indexed, the newest by
    recency, then by path; a repository with none is left out."""
    out = {}
    for key, entries in world.repos().items():
        if own is not None and key == _key(own):
            out[key] = own
            continue
        live = [e for e in entries if e.on and index(e.path) is not None]
        if live:
            out[key] = min(live, key=lambda e: (-recency(e.path), e.path))
    return out


def merge(lists, k):
    """[(entry, mode, hits)] -> up to k (entry, hit). All by meaning: by score. Else by rank, a repository at a time:
    those by meaning first, then by keywords, each group by its best hit (BM25 does not compare across repositories)."""
    lists = [l for l in lists if l[2]]
    if all(mode == 'meaning' for _, mode, _ in lists):
        rows = [(e, h) for e, _, hits in lists for h in hits]
        return sorted(rows, key=lambda r: -r[1]['score'])[:k]
    best = lambda l: -max(h['score'] for h in l[2])
    order = (sorted([l for l in lists if l[1] == 'meaning'], key=best) +
             sorted([l for l in lists if l[1] != 'meaning'], key=best))
    return [(e, hits[i]) for i in range(max(len(l[2]) for l in order)) for e, _, hits in order if i < len(hits)][:k]


def _how(modes, keywords):
    if modes and all(m == 'meaning' for m in modes):
        return 'by meaning'
    if all(m != 'meaning' for m in modes):
        return keywords
    return 'by meaning where the vectors are made, else by keywords'


def _line(e, h, world):
    return (f"{label(e, world)}: {os.path.join(e.path, h['path'])}:{h['start']}-{h['end']}  {h['name'][:60]}  "
            f"({h['score']})")


def _from(pool, query, n, index):
    """The lists [(entry, mode, hits)] of the copies in pool that can answer, hits by meaning or keywords alone."""
    out = []
    for e in pool:
        ix = None if (not e.on or Ignore(e.path).off) else index(e.path)
        if ix is not None:
            mode, hits = ix.search(query, n)
            out.append((e, mode, [h for h in hits if not h.get('unvectored')]))
    return out


def _others(world, own, query, index):
    """The lines of the other repositories' best hits, up to OTHERS, after 'From other repositories:'; and the modes of the repositories shown."""
    pool = [e for key, e in chosen(world, own, index).items() if key != _key(own)]
    lists = _from(pool, query, OTHERS, index)
    rows = merge(lists, OTHERS)
    if not rows:
        return [], []
    shown = {id(e) for e, _ in rows}
    modes = [m for e, m, _ in lists if id(e) in shown]
    return ['From other repositories:'] + [_line(e, h, world) for e, h in rows], modes


def _unavailable(own, world):
    """Why the own copy cannot answer, or None: its message."""
    if not own.on:
        return OFF_COPY % label(own, world)
    if Ignore(own.path).off:
        return OFF_IGNORE
    return None


def _missing(e, state):
    f = _Folder(e.path, e.name)
    if e.path in state['failed']:
        return service._set_aside([f], False)
    return service._waiting([f], False, state)


def _own_lines(e, hits, k, full):
    best = [h for h in hits if not h.get('unvectored')][:k]
    late = [h for h in hits if h.get('unvectored')][:2]
    return [f"{os.path.join(e.path, h['path']) if full else h['path']}:{h['start']}-{h['end']}  {h['name'][:60]}  "
            f"({'by keywords, no vector yet' if h.get('unvectored') else h['score']})" for h in best + late]


def _answer(world, e, k, query, state, index, keywords, full, tail=(), modes=()):
    """The header and lines of one repository's copy, and `tail` (more lines) after: its message when it cannot."""
    why = _unavailable(e, world)
    if why is None:
        ix = index(e.path)
        if ix is None:
            why = _missing(e, state)
    if why is not None:
        return '\n'.join([why] + list(tail))
    mode, hits = ix.search(query, k)
    lines = _own_lines(e, hits, k, full)
    if not lines and not tail:
        return NOTHING
    how = _how([mode] + list(modes), keywords)
    head = (f"Files by relevance, {how} ({ix.counts()['files']} files indexed in {label(e, world)}"
            f"{service.PAUSED.get(state['paused'], '')}):")
    return '\n'.join([head] + lines + list(tail))


def _sibling(world, own, index):
    """The other copy of the tab's repository that is on and indexed, the newest by recency, then by path; or None."""
    live = [e for e in world.repos().get(_key(own), []) if e.path != own.path and e.on and index(e.path) is not None]
    return min(live, key=lambda e: (-recency(e.path), e.path)) if live else None


def _from_sibling(world, own, sib, k, query, state, index, keywords, tail, modes):
    """A new worktree's answer while its own index is built: its sibling's hits, each path the worktree's own, those
    of files not there left out; None when nothing is left of them and there is nothing else to say."""
    ix = index(sib.path)
    if ix is None:
        return None
    mode, hits = ix.search(query, min(40, 2 * k))
    hits = [h for h in hits if os.path.exists(os.path.join(own.path, h['path']))]
    lines = _own_lines(own, hits, k, False)
    if not lines and not tail:
        return NOTHING
    how = _how([mode] + list(modes), keywords)
    head = (f"Files by relevance, {how}, from {sib.path}'s index on {branch(sib.path)} while this worktree's is "
            f"built: line numbers may differ here ({ix.counts()['files']} files indexed"
            f"{service.PAUSED.get(state['paused'], '')}):")
    return '\n'.join([head] + lines + list(tail))


def _named(world, repo):
    """The repositories (key -> Entries) that `repo` names, by name or owner/name, any case."""
    want = repo.strip().lower()
    out = {}
    for key, entries in world.repos().items():
        names = {entries[0].name.lower(), label(entries[0], world).lower(), _two(key).lower()} - {''}
        if want in names:
            out[key] = entries
    return out


def search_across(here, query, k, repo, world, index, ready, keywords):
    """codebase_search's answer for a tab in `here`: its own repository first, then the best of the others (note 241).
    `index(path)` is a copy's Index or None; `ready(paths)` marks the copies it is given searched, checks them, and
    gives the indexer's state; only the tab's own copy and the one `repo` names are given it."""
    own = world.own(here)
    in_repo = own is not None and own.kind != 'folder'
    if repo:
        found = _named(world, repo)
        if not found:
            labels = sorted(label(es[0], world) for es in world.repos().values())
            more = f', and {len(labels) - SOME} more' if len(labels) > SOME else ''
            return f"No repository is called {repo!r}. Some are: {', '.join(labels[:SOME])}{more}."
        if len(found) > 1:
            labels = sorted(label(es[0], world) for es in found.values())
            return f"Several repositories are called {repo!r}: {', '.join(labels)}. Name one of them."
        (key, _), = found.items()
        target = own if own is not None and key == _key(own) else chosen(world, own, index).get(key)
        if target is None:
            return (f"No copy of {label(next(iter(found.values()))[0], world)} can be searched: each is off or not "
                    f"indexed yet. Use grep meanwhile.")
        live = [e.path for e in (own, target) if e is not None and e.on]
        state = ready(list(dict.fromkeys(live)))
        k = max(1, min(20, int(k))) if k else service.default_k(1)
        return _answer(world, target, k, query, state, index, keywords, target is not own or not in_repo)
    if in_repo:
        state = ready([own.path] if own.on else [])
        k = max(1, min(20, int(k))) if k else service.default_k(1)
        tail, modes = _others(world, own, query, index)
        if own.on and _unavailable(own, world) is None and index(own.path) is None:
            sib = _sibling(world, own, index)
            said = sib and _from_sibling(world, own, sib, k, query, state, index, keywords, tail, modes)
            if said:
                return said
        return _answer(world, own, k, query, state, index, keywords, False, tail, modes)
    # not in a repository: every repository's best, ranked together
    state = ready([own.path] if own is not None and own.on else [])
    k = max(1, min(20, int(k))) if k else 8
    lists = _from(chosen(world, own, index).values(), query, k, index)
    rows = merge(lists, k)
    first = [NOT_INDEXED % here] if own is None else []
    if not rows:
        waiting = service._waiting([], False, state) if world.copies and not lists else NOTHING
        return '\n'.join(first + [waiting])
    how = _how([m for _, m, hits in lists if hits], keywords)
    head = (f"Files by relevance across {len([1 for l in lists if l[2]])} repositories, {how}"
            f"{service.PAUSED.get(state['paused'], '')}:")
    return '\n'.join(first + [head] + [_line(e, h, world) for e, h in rows])


# ---- the file list with a message (note 241, step 4)


def files_across(here, query, k, world, index):
    """Up to k files for a message sent from `here`, by meaning only: {'files': [{path, start, end, score}], 'why'}.
    Inside a repository its own copy's best, as step 1's lists were; outside one, none. Paths are absolute. Nothing is
    checked or marked searched: it answers from what the indexes hold, at once. `why` says why there are none: 'off',
    'not indexed', 'not by meaning', 'nothing' or 'outside a repository'."""
    k = max(1, min(20, int(k))) if k else 5
    own = world.own(here)
    row = lambda e, h: {'path': os.path.join(e.path, h['path']), 'start': int(h['start']), 'end': int(h['end']),
                        'score': float(h['score'])}
    if own is not None and own.kind != 'folder':
        if _unavailable(own, world) is not None:
            return {'files': [], 'why': 'off'}
        ix = index(own.path)
        if ix is None:
            return {'files': [], 'why': 'not indexed'}
        mode, hits = ix.search(query, k)
        if mode != 'meaning':
            return {'files': [], 'why': 'not by meaning'}
        rows = [row(own, h) for h in hits if not h.get('unvectored')][:k]
        return {'files': rows, 'why': None if rows else 'nothing'}
    # outside a repository: none. Ranking every repository's vectors took 77 s to 155 s on a machine of 158 copies
    # (2026-12-13); 11 s, or 1.7 s once read, after each copy's read stopped going through the whole store (2026-12-18);
    # and about 1 s, or 0.25 to 0.4 s once read, from each copy's vectors file (2026-12-19): still past the 300 ms a
    # message waits, so the message goes without it, and the service would go on working for nothing
    return {'files': [], 'why': 'outside a repository'}


# ---- codebase_status across the repositories


def _state(e, index, state, world):
    """One copy's state in the repositories' list: the first that holds."""
    if not e.on:
        return 'off'
    if Ignore(e.path).off:
        return 'off (.codebaseignore is *)'
    if e.path in state['failed']:
        return service.SET_ASIDE
    if e.temp and e.path not in world.roots:
        return 'not indexed: a worktree under the temporary folder, indexed once a tab searches in it'
    job = state['job']
    queue = [j['root'] for j in state['queue']]
    queued = f", {service.ordinal(queue.index(e.path) + 1)} in the queue" if e.path in queue else ''
    if job and job['root'] == e.path and job['phase'] == 'keywords':
        return f"being built, {job['done']} of {job['total']} files"
    ix = index(e.path)
    if ix is None:
        return 'not built yet' + queued
    s = service.summary(ix)
    meaning = (f", meaning {100 * s['vectors'] // s['sections']}%" if s['meaning'] and s['sections'] else '')
    return 'keywords ready' + meaning + queued


def _own_status(here, world, own, index, state):
    if own is None:
        return NOT_INDEXED % here
    why = _unavailable(own, world)
    if why:
        return why
    return service._line(service._Folder(own.path), index(own.path), state)


def status_across(here, world, index, state, said):
    """codebase_status's answer for a tab in `here`: its own line, then every repository's state, the tab's own first
    (note 241). `index(path)` is a copy's Index or None; `state` the indexer's progress(); `said` comes after the
    queue's pause, before what is left out."""
    own = world.own(here)
    repos = world.repos()
    shown = []
    for key, entries in repos.items():
        if own is not None and key == _key(own):
            shown.append((own, True))
            continue
        best = min(entries, key=lambda e: (not e.on, index(e.path) is None, -recency(e.path), e.path))
        shown.append((best, False))
    shown.sort(key=lambda t: (not t[1], label(t[0], world).lower(), t[0].path))
    lines = [f"Search: {_own_status(here, world, own, index, state)}", f'Repositories ({len(shown)}):']
    lines += [f"- {label(e, world)}{' (yours)' if mine else ''}: {_state(e, index, state, world)}"
              for e, mine in shown]
    lines.append(f"{service.PAUSED.get(state['paused'], '')}{said} Also left out: {service.LEFT_OUT}"
                 f" Indexes under {base_dir(create=False)}.")
    return '\n'.join(lines)
