"""Codebase search scope: the per-workspace / per-copy switches (note 206). Standard library only; Python 3.8.

The switches file is JSON, {"workspaces": {real path: bool}, "copies": {real path: bool}}, written by the Node side
(src/searchSwitches.js, the same rule). Here it is only read."""
import json
import os
import re
import tempfile
from collections import namedtuple

Switch = namedtuple('Switch', 'value source place')


def switches_path():
    return os.environ.get('CODEINDEX_SWITCHES') or os.path.join(
        os.path.expanduser('~'), '.config', 'agentic-works', 'codebase-search.json')


def _bools(v):
    return isinstance(v, dict) and all(isinstance(x, bool) for x in v.values())


def read_switches(path=None):
    """{'workspaces': {...}, 'copies': {...}}: both empty with no file; None when the file cannot be read."""
    path = path or switches_path()
    if not os.path.exists(path):
        return {'workspaces': {}, 'copies': {}}
    try:
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    out = {}
    for key in ('workspaces', 'copies'):
        v = data.get(key, {})
        if not _bools(v):
            return None
        out[key] = v
    return out


def _holds(holder, path):
    """holder is path or above it, by whole segments."""
    return path == holder or path.startswith(holder.rstrip('/') + '/')


def _holder_value(holder, holders, store):
    v = store['workspaces'].get(holder)
    if isinstance(v, bool):
        return v
    outer = [h for h in holders if h != holder and _holds(h, holder)]
    if outer:
        return _holder_value(max(outer, key=len), holders, store)
    return True


def _by_holders(path, holders, store):
    above = [h for h in holders if h != path and _holds(h, path)]
    if not above:
        return Switch(True, 'none', None)
    h = max(above, key=len)
    return Switch(_holder_value(h, holders, store), 'workspace', h)


def switch_of(path, kind, main, holders, store):
    """(value, source, place); source is 'copy', 'main', 'workspace' or 'none'."""
    own = store['workspaces'] if kind == 'folder' else store['copies']
    if isinstance(own.get(path), bool):
        return Switch(own[path], 'copy', path)
    if kind == 'worktree' and main:
        m = store['copies'].get(main)
        if isinstance(m, bool):
            return Switch(m, 'main', main)
        return Switch(_by_holders(main, holders, store).value, 'main', main)
    return _by_holders(path, holders, store)


Copy = namedtuple('Copy', 'path kind main temp')


def _real(p):
    return os.path.realpath(p)


def temp_dirs():
    env = os.environ.get('CODEINDEX_TEMP_DIRS')
    raw = [x for x in env.split(os.pathsep) if x] if env else [tempfile.gettempdir(), '/tmp']
    out = []
    for x in raw:
        r = _real(x)
        if r not in out:
            out.append(r)
    return out


def is_temp(path):
    p = _real(path)
    return any(_holds(t, p) and t != p for t in temp_dirs())


def top_of(folder):
    """The nearest folder up from folder, itself included, that holds a .git (a folder, or a file)."""
    cur = _real(folder)
    while True:
        if os.path.lexists(os.path.join(cur, '.git')):
            return cur
        up = os.path.dirname(cur)
        if up == cur:
            return None
        cur = up


def _read(path):
    try:
        with open(path, encoding='utf-8', errors='replace') as f:
            return f.read().strip()
    except OSError:
        return None


def git_dir(root):
    """The real path of the git folder of top_of(root): read from files alone, git is never run."""
    top = top_of(root)
    if top is None:
        return None
    dot = os.path.join(top, '.git')
    if os.path.isdir(dot):
        return _real(dot)
    text = _read(dot)
    if text is None or not text.startswith('gitdir:'):
        return None
    target = text[len('gitdir:'):].strip()
    g = _real(os.path.join(top, target))
    return g if os.path.isdir(g) else None


def common_dir(gdir):
    text = _read(os.path.join(gdir, 'commondir'))
    if text:
        return _real(os.path.join(gdir, text))
    return gdir


def branch(root):
    """The branch HEAD of root's checkout is on (`ref: refs/heads/X` gives X); a detached HEAD, its first 12
    characters; '' with none. Read from the git folder's HEAD file: git is never run."""
    gdir = git_dir(root)
    text = _read(os.path.join(gdir, 'HEAD')) if gdir else None
    if not text:
        return ''
    if text.startswith('ref:'):
        ref = text[4:].strip()
        return ref[len('refs/heads/'):] if ref.startswith('refs/heads/') else ref
    return text[:12]


def main_of(root):
    """For a linked worktree, the folder holding its common git folder (named .git); else None."""
    gdir = git_dir(root)
    if gdir is None:
        return None
    common = common_dir(gdir)
    if common == gdir or os.path.basename(common) != '.git':
        return None
    return os.path.dirname(common)


def worktrees(root):
    """The linked worktrees of root's repository that exist, real paths, sorted, root itself left out."""
    gdir = git_dir(root)
    if gdir is None:
        return []
    top = top_of(root)
    wdir = os.path.join(common_dir(gdir), 'worktrees')
    try:
        names = os.listdir(wdir)
    except OSError:
        return []
    out = set()
    for n in names:
        text = _read(os.path.join(wdir, n, 'gitdir'))
        if not text:
            continue
        wt = os.path.dirname(text)
        if os.path.basename(text) == '.git' and os.path.isdir(wt):
            r = _real(wt)
            if r != top:
                out.add(r)
    return sorted(out)


def _children(folder):
    """Folders directly in folder, not hidden, links followed, that hold a .git."""
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return []
    return [os.path.join(folder, n) for n in names
            if not n.startswith('.') and os.path.isdir(os.path.join(folder, n))
            and os.path.lexists(os.path.join(folder, n, '.git'))]


def find_copies(workspaces, folders, home=None):
    """The checkouts, worktrees and loose folders search covers: Copies sorted by path, each real path once."""
    home = _real(home or os.path.expanduser('~'))
    found = {}
    repos = []

    def add(path, kind, main, temp):
        if path not in found:
            found[path] = Copy(path, kind, main, temp)

    def take_repo(path):
        main = main_of(path)
        if main:
            add(path, 'worktree', main, is_temp(path))
        else:
            add(path, 'checkout', None, False)
        repos.append(path)

    for w in workspaces:
        if os.path.isdir(w):
            for c in _children(w):
                take_repo(_real(c))
    for f in folders:
        if not os.path.isdir(f):
            continue
        top = top_of(f)
        if top is not None:
            take_repo(top)
            continue
        r = _real(f)
        for c in _children(r):
            take_repo(_real(c))
        if r != home:
            add(r, 'folder', None, False)
    for r in list(repos):
        m = main_of(r)
        if m and os.path.isdir(m):             # a linked worktree's main checkout is a copy too
            add(m, 'checkout', None, False)
    for r in list(repos):
        for wt in worktrees(r):
            m = main_of(wt)
            if m:
                add(wt, 'worktree', m, is_temp(wt))
            else:
                add(wt, 'checkout', None, False)
    return sorted(found.values(), key=lambda c: c.path)


Entry = namedtuple('Entry', 'path kind main temp key name on source place')

_ids = {}           # common dir: (its config's mtime, (key, name))


def _origin(config):
    """The url of [remote "origin"] in a git config's text, or None."""
    inside = False
    for line in config.splitlines():
        t = line.strip()
        if t.startswith('['):
            inside = re.match(r'^\[remote\s+"origin"\]', t) is not None
        elif inside:
            m = re.match(r'^url\s*=\s*(.*)$', t)
            if m and m.group(1).strip():
                return m.group(1).strip()
    return None


def _normal(url):
    """github.com/owner/repo from an origin url of any common spelling."""
    s = url.strip()
    if '://' in s:
        host, _, path = s.split('://', 1)[1].partition('/')
    elif re.match(r'^[^/:]+:', s) and not s.startswith('/'):
        host, _, path = s.partition(':')
    else:
        host, path = '', s
    host = host.rsplit('@', 1)[-1]
    host = re.sub(r':\d*$', '', host)
    path = path.strip('/')
    if path.endswith('.git'):
        path = path[:-4]
    path = path.rstrip('/')
    return ('%s/%s' % (host, path) if host else path).lower()


def identity(root):
    """(key, name) of the repository root belongs to: its origin's url made plain ('github.com/owner/repo', 'repo');
    with no origin, (its common git folder, the name of its main checkout or of root). Kept while the config holds."""
    gdir = git_dir(root)
    if gdir is None:
        r = _real(root)
        return (r, os.path.basename(r))
    common = common_dir(gdir)
    cfg = os.path.join(common, 'config')
    try:
        mtime = os.stat(cfg).st_mtime
    except OSError:
        mtime = None
    hit = _ids.get(common)
    if hit and hit[0] == mtime:
        return hit[1]
    url = _origin(_read(cfg) or '')
    key = _normal(url) if url else ''
    if key:
        out = (key, key.rstrip('/').rsplit('/', 1)[-1])
    else:
        main = main_of(root)
        out = (common, os.path.basename(main or top_of(root) or _real(root)))
    _ids[common] = (mtime, out)
    return out


def recency(root):
    """The time in the last line of root's logs/HEAD (in its git folder); 0 with none."""
    gdir = git_dir(root)
    if gdir is None:
        return 0
    text = _read(os.path.join(gdir, 'logs', 'HEAD'))
    if not text:
        return 0
    try:
        return int(text.splitlines()[-1].split('\t', 1)[0].split()[-2])
    except (IndexError, ValueError):
        return 0


def _strs(v):
    return [x for x in v if isinstance(x, str) and os.path.isabs(x)] if isinstance(v, list) else []


def _threads(w):
    t = w.get('threads')
    try:
        return 1 if isinstance(t, bool) else int(t)
    except (TypeError, ValueError, OverflowError):
        return 1


class World:
    """What search covers now: copies ({path: Entry}), holders, roots (the copies to keep up to date), off (the copies
    switched off), threads, and broken (the switches could not be read: every copy reads as on)."""

    def __init__(self):
        self.copies, self.holders, self.roots, self.off = {}, [], [], []
        self.threads, self.broken = 1, False
        self._store, self._home = {'workspaces': {}, 'copies': {}}, None

    def _entry(self, path, kind, main, temp):
        if self.broken:
            sw = Switch(True, 'none', None)
        else:
            sw = switch_of(path, kind, main, self.holders, self._store)
        if kind == 'folder':
            key, name = path, os.path.basename(path.rstrip('/')) or path
        else:
            key, name = identity(path)
        return Entry(path, kind, main, temp, key, name, sw.value, sw.source, sw.place)

    @classmethod
    def make(cls, windows, store, searched, now, idle_s, home=None):
        w = cls()
        w.broken = store is None
        w._store = store if store is not None else w._store
        w._home = home
        spaces = sorted({_real(x) for win in windows for x in _strs(win.get('workspaces'))})
        folders = sorted({_real(x) for win in windows for x in _strs(win.get('folders'))})
        w.holders = sorted({h for h in spaces if os.path.isdir(h)} |
                           {f for f in folders if os.path.isdir(f) and top_of(f) is None})
        for c in find_copies(spaces, folders, home):
            w.copies[c.path] = w._entry(c.path, c.kind, c.main, c.temp)
        w.off = sorted(p for p, e in w.copies.items() if not e.on)
        recent = {_real(r) for r, t in searched.items() if now - t < idle_s}
        w.roots = sorted(p for p, e in w.copies.items()
                         if e.on and (not e.temp or p in recent))
        w.threads = max(1, min(8, max([_threads(x) for x in windows], default=1)))
        return w

    def own(self, here):
        """The deepest copy holding here; a worktree made since the last poll, of a main checkout that is a copy, is
        made an Entry now and returned, not stored (the next poll adds it); else None."""
        here = _real(here)
        found = [p for p in self.copies if _holds(p, here)]
        if found:
            return self.copies[max(found, key=len)]
        top = top_of(here)
        main = main_of(top) if top else None
        if main and main in self.copies:
            e = self._entry(top, 'worktree', main, is_temp(top))
            return e
        return None

    def repos(self):
        """key -> its Entries; a loose folder is a repository of its own, keyed by its path."""
        out = {}
        for e in self.copies.values():
            out.setdefault(e.path if e.kind == 'folder' else e.key, []).append(e)
        return out
