"""The codebase index of one directory tree (design: docs/notes/201-codebase-indexing.md; how it is stored: note 206,
Building it).

Its files are cut into sections (Python functions and classes, Markdown sections, windows of lines) and kept in a
SQLite FTS5 table for keyword search (BM25): a keyword index per tree (a copy of a repository, say), which keeps no copy
of the sections' text where SQLite can do without (3.43 and newer). When an embedding model can be loaded, each section
also gets a vector, for search by meaning, kept at 8 bits in one store for the machine, by the section's text and the
model: copies of a repository share theirs. Both live outside the repository, under ~/.cache/codebase-index/ (a tree's
keyword index in <hash of the root>/), private to the user, and are brought up to date by size and modification time,
then content hash: an unchanged file is not read again, and a section whose text is unchanged keeps its vector. Several
processes may share them (each Claude Code or Codex process starts its own server): one at a time updates a tree's
index, the others read. Credentials are kept out: a file whose name says it holds them, and a section whose text holds
one; where one got in (an older version, or older rules), the next update drops it, deletes its vectors at once
(overwritten in place: the store is never rewritten), and rewrites the keyword index's files so no copy of it is left.

Standard library only, but for the embeddings (numpy and fastembed), which are optional.
"""
import ast
import fnmatch
import hashlib
import json
import os
import pathlib
import re
import sqlite3
import subprocess
import time
import warnings

VERSION = 2                     # 2: a keyword index per tree, keywords.db, and the machine's vectors.db (1: index.db)
RULES = 1                       # what counts as a credential, by version: a section put in under older rules is read again
MODEL = 'sentence-transformers/all-MiniLM-L6-v2'
MAX_BYTES = 256 * 1024          # a bigger file is data, not code or prose
MAX_FILES = 50000               # the workspace root only; a tree this big is not one to index
WINDOW, OVERLAP = 60, 10        # lines, for files with no structure to follow
MAX_CHARS = 2000                # a section's vector is made from its head: about 256 tokens
WIPE_WAIT_MS = 2000             # how long a wipe waits for another process's read to end, before the next update has it
REREAD_S = 60                   # a copy's vectors in memory, read again for what other copies add at most this often
SCORE_ROWS = 16384              # vectors scored at a time: their float32 copy stays small (24 MB at 384 dimensions)
# a keyword index without the sections' text (FTS5 without content, its rows still deletable: SQLite 3.43): a result
# reads its lines from the file. Decides the form of a new keyword index only; one keeps the form it was made in
CONTENTLESS = sqlite3.sqlite_version_info >= (3, 43, 0)
SKIP_DIRS = {'.git', '.hg', '.svn', 'node_modules', '__pycache__', '.venv', 'venv', '.tox', '.mypy_cache', '.pytest_cache'}
SKIP_NAMES = {'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'poetry.lock', 'Pipfile.lock', 'uv.lock', 'go.sum',
              'Cargo.lock', 'composer.lock', 'Gemfile.lock'}
SKIP_EXT = {'.pdf', '.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg', '.webp', '.bmp', '.zip', '.gz', '.tgz', '.bz2', '.xz',
            '.7z', '.tar', '.jar', '.war', '.whl', '.egg', '.pyc', '.so', '.dylib', '.dll', '.exe', '.bin', '.o', '.a',
            '.class', '.parquet', '.pkl', '.npy', '.npz', '.onnx', '.pt', '.db', '.sqlite', '.xlsx', '.xls', '.docx',
            '.pptx', '.woff', '.woff2', '.ttf', '.otf', '.mp3', '.mp4', '.wav', '.mov', '.vsix'}
# secrets, whatever git says: their names. With them the files a tool keeps its credentials in (2026-12-05: gcloud's GKE
# plugin keeps an access token beside its kubeconfig, and one at the root of a folder that is no repository was indexed)
SECRET_NAMES = {'.env', '.netrc', '.npmrc', '.pypirc', 'credentials', 'credentials.json', 'service-account.json',
                'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519', 'auth.json', '.credentials.json',
                'gke_gcloud_auth_plugin_cache', 'application_default_credentials.json', 'kubeconfig', 'kubeconfig.yaml',
                'kubeconfig.yml', '.kubeconfig', '.git-credentials', '.pgpass', 'accessTokens.json', 'msal_token_cache.json',
                'terraform.tfstate.backup'}
SECRET_PREFIXES = ('.env.',)    # .env.local, .env.production
# keys, key stores, and Terraform's state, which keeps its resources' passwords and keys as they are
SECRET_EXT = {'.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.kdbx', '.gpg', '.pat', '.kubeconfig', '.tfstate'}

warnings.filterwarnings('ignore', category=SyntaxWarning)   # a repository's own odd escapes are not ours to report


def secret_name(rel):
    """Whether a file's name says it holds secrets: a key, a key store, or where a tool keeps its credentials."""
    name = rel.rsplit('/', 1)[-1]
    return name in SECRET_NAMES or name.startswith(SECRET_PREFIXES) or os.path.splitext(name)[1].lower() in SECRET_EXT


PAGING = re.compile(r'(?:^|[_.-])(?:next|page|continuation|cursor|sync|resume)[_.-]$', re.I)
DOTTED = re.compile(r'[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$')


def _vendor_key(m, text):
    v = m.group(0)                                          # sk-learn-…: words, not a key
    return bool(re.search(r'[0-9]', v[3:]) or (re.search(r'[a-z]', v) and re.search(r'[A-Z]', v)))


def _field(m, text):
    """A field named for a secret, given a long value: one when the value has a digit in it and is not code, that is
    not a path, an environment read or a page of results' token, nor, unquoted, a dotted name or a call."""
    value = m.group(3)
    if not re.search(r'[0-9]', value) or value.startswith(('/', '~', 'process.env', 'os.environ', 'env.')):
        return False
    if m.group(2).lower().endswith('token') and PAGING.search(m.group(1)):
        return False
    return text[m.start(3) - 1] in '"\'`' or not (DOTTED.match(value) or text[m.end(3):m.end(3) + 1] in ('(', '['))


# credentials in a file's text, in the forms the secret check names (src/secretCheck.js, its named rules), and Google's
# access tokens; a field named for a secret needs a longer value here, 16 characters with a digit, as a credential file
# writes one: a section that holds one is not indexed. Each form comes after what any match of it holds in lower case,
# looked for first in the text's lower case: a form opening on a lookbehind is tried at every character, and the forms
# alone made the keyword index three times as slow to build (the agentic-works repository: 2.9 s, against 1.05 s)
CREDENTIALS = [(re.compile(gate), re.compile(form), check) for gate, form, check in [
    ('private key', r'-----(?:BEGIN|END) (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----', None),
    ('eyj', r'(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{10,}', None),
    ('gh[pousr]_|github_pat_', r'(?<![A-Za-z0-9_])(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})(?![A-Za-z0-9_])', None),
    ('sk-', r'(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{20,}', _vendor_key),
    ('akia|asia', r'(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])', None),
    ('xox[bpar]-', r'(?<![A-Za-z0-9])xox[bpar]-[A-Za-z0-9-]{10,}', None),
    ('aiza', r'(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])', None),
    (r'ya29\.', r'(?<![A-Za-z0-9_-])ya29\.[A-Za-z0-9_-]{20,}', None),
    ('://', r'(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]*://[^\s/:@]*:[^\s/@]+@[^\s/@]+', None),
    (r'''(?:word|wd|secret|key|token)["']?[ \t]*[=:][ \t]*["'`]?[a-z0-9._~+/=-]{16}''',      # how each name below ends
     r'''(?i)(?<![A-Za-z0-9][_.-])(?<![A-Za-z0-9])((?:[A-Za-z0-9]+[_.-])*)'''
     r'''(password|passwd|pwd|secret|api[_-]?key|apikey|(?:access|refresh|session|auth|id|bearer)[_-]?token|'''
     r'''client[_-]?secret|secret[_-]?(?:access[_-]?)?key|private[_-]?key|token)'''
     r'''["']?[ \t]*[=:][ \t]*["'`]?([A-Za-z0-9._~+/=-]{16,})''', _field),
]]


def credential(text):
    """Whether a text holds a credential: a private key, a token or key in the form its issuer gives it, a password in
    an address, or a field named for a secret with a long value."""
    low = text.lower()
    for gate, form, check in CREDENTIALS:
        if gate.search(low):
            for m in form.finditer(text):
                if check is None or check(m, text):
                    return True
    return False


def base_dir(create=True):
    """Where the indexes live, the machine's vector store among them: outside every tree, private to the user. Made on
    the way, unless only asked after."""
    d = os.environ.get('CODEINDEX_CACHE') or os.path.join(os.environ.get('XDG_CACHE_HOME') or os.path.join(os.path.expanduser('~'), '.cache'), 'codebase-index')
    if create:
        os.makedirs(d, mode=0o700, exist_ok=True)
        if os.name == 'posix' and os.stat(d).st_mode & 0o077:
            try:            # an older version made it on the way to a tree's folder, as the umask had it; the store is here now
                os.chmod(d, 0o700)
            except OSError:
                pass
    return d


def cache_dir(root, create=True):
    """Where a tree's keyword index lives: a folder of its own under base_dir(). Made on the way, unless only asked after."""
    d = os.path.join(base_dir(create), hashlib.sha256(os.path.realpath(root).encode()).hexdigest()[:16])
    if create:
        os.makedirs(d, mode=0o700, exist_ok=True)
    return d


def store_path():
    """The machine's vector store: a vector per section text and model, whichever copy of a tree made it."""
    return os.path.join(base_dir(), 'vectors.db')


def to_int8(m):
    """Vectors at 8 bits, as the store keeps them: each row as whole numbers from -127 to 127, and the scale that gives
    its values back (its largest magnitude over 127; 1.0 for a row of zeros)."""
    import numpy as np
    m = np.asarray(m, dtype=np.float32)
    top = np.abs(m).max(axis=1) if m.size else np.zeros(len(m), np.float32)
    q = np.rint(m * (127 / np.where(top > 0, top, 1))[:, None]).astype(np.int8)
    return q, np.where(top > 0, top / 127, 1).astype(np.float32)


# a vector per section text and model, 8-bit with a scale; when a copy last used it, and the credential rules its text
# was screened under (a vector no section has confirmed under the current rules goes in finish_rescreen())
STORE = '''
    CREATE TABLE IF NOT EXISTS {s}.vectors(hash TEXT, model TEXT, vec BLOB, scale REAL, used INTEGER, rules INTEGER,
                                           PRIMARY KEY(hash, model)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS {s}.vectors_used ON vectors(used);
    CREATE TABLE IF NOT EXISTS {s}.meta(key TEXT PRIMARY KEY, value TEXT);
'''

# a copy's sections with their vectors: the sections first, each one's vector then found by the store's key. The store
# holds every copy's vectors, and SQLite, with no statistics to go by, read all of them for each copy (2.3 s for one of
# 79 sections; 173 s for a search across 97 repositories, 2026-12-18): CROSS JOIN keeps the order as written
WITH_VECTORS = 'sections s CROSS JOIN v.vectors x ON x.hash = s.hash AND x.model = ?'


def _wal(db, schema):
    """A database in WAL mode, which is set once, as its file is made. Processes making it at the same moment (tabs
    started together, each opening the store) conflict, and SQLite says busy at once rather than wait, each holding the
    read lock the other's switch needs gone: a moment later, one has switched it."""
    for wait in (0.05, 0.1, 0.2, 0.4, 0.8, 1.6):
        try:
            db.execute('PRAGMA %s.journal_mode=WAL' % schema)
            return
        except sqlite3.OperationalError:
            time.sleep(wait)
    db.execute('PRAGMA %s.journal_mode=WAL' % schema)


def _open_store(db, schema):
    """The store's settings on a connection, and its tables where it has none yet. Its deleted content is overwritten
    in place (secure delete): the store, gigabytes, is never rewritten."""
    _wal(db, schema)
    db.execute('PRAGMA %s.secure_delete=ON' % schema)
    db.executescript(STORE.format(s=schema))


def _read_only(path):
    """A connection that only reads, and makes no file where there is none (mode=ro, which only a URI carries)."""
    return sqlite3.connect(pathlib.Path(os.path.abspath(path)).as_uri() + '?mode=ro', uri=True, timeout=30)


def _generation(db, schema='main'):
    r = db.execute("SELECT value FROM %s.meta WHERE key='generation'" % schema).fetchone()
    return int(r[0]) if r else 0


def _bump(db, schema='main'):
    """A file's contents changed: a reader holding a copy reads them again. One statement, so that two writers never
    both write the same number."""
    db.execute("INSERT OR REPLACE INTO {s}.meta VALUES ('generation', (SELECT COALESCE(MAX(CAST(value AS INTEGER)), 0) + 1 "
               "FROM {s}.meta WHERE key='generation'))".format(s=schema))


class Ignore:
    """`.codebaseignore` at the root: a pattern a line, `#` for comments. `dir/` leaves out a directory, any other
    pattern is matched against the whole relative path (`*.min.js`, `docs/tickets/*`). A file that is just `*` turns
    search off for the tree."""

    def __init__(self, root):
        self.patterns = []
        try:
            with open(os.path.join(root, '.codebaseignore'), encoding='utf-8') as f:
                self.patterns = [l.strip() for l in f if l.strip() and not l.lstrip().startswith('#')]
        except OSError:
            pass
        self.off = self.patterns == ['*']

    def skip(self, rel):
        parts = rel.split('/')
        if any(p in SKIP_DIRS or p.startswith('.venv') for p in parts[:-1]):
            return True
        if parts[-1] in SKIP_NAMES or os.path.splitext(parts[-1])[1].lower() in SKIP_EXT or secret_name(parts[-1]):
            return True
        for p in self.patterns:
            if p.endswith('/'):
                if rel.startswith(p) or ('/' + p) in ('/' + rel):
                    return True
            elif fnmatch.fnmatch(rel, p):
                return True
        return False


def git_files(root):
    """A repository's files as git lists them, relative to root: tracked, and untracked but not ignored. None where
    root is in no repository."""
    try:
        out = subprocess.run(['git', '-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
                             capture_output=True, check=True, timeout=60).stdout.decode('utf-8', 'replace')
    except (OSError, subprocess.SubprocessError):
        return None
    return sorted({p for p in out.split('\0') if p})


def list_files(root, ignore):
    """The tree's files, relative. In a repository, every file git lists (tracked, and untracked but not ignored), with no
    cap. Elsewhere, a walk of the loose files only: a folder holding a .git, at any depth, is a checkout and is left out
    (search finds it as its own copy), as is every hidden file and directory (no .gitignore to go by, and a hidden file
    at a home's root is a shell's history or a tool's credentials). The home folder itself gives none. MAX_FILES caps
    the walk only."""
    names = git_files(root)
    if names is not None:
        return [p for p in names if not ignore.skip(p)]
    if os.path.realpath(root) == os.path.realpath(os.path.expanduser('~')):
        return []
    names, seen = [], set()
    # links are followed, each real directory once: a link back up the tree, or to one already taken, is pruned
    for d, dirs, files in os.walk(root, followlinks=True):
        real = os.path.realpath(d)
        if real in seen:
            dirs[:] = []
            continue
        seen.add(real)
        rel = os.path.relpath(d, root).replace(os.sep, '/')
        rel = '' if rel == '.' else rel + '/'
        if rel and ignore.skip(rel):               # the root's .codebaseignore prunes the walk: what it names is never listed
            dirs[:] = []
            continue
        if d != root and os.path.exists(os.path.join(d, '.git')):   # a checkout: its own copy, not this folder's files
            dirs[:] = []
            continue
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS and not x.startswith('.') and not ignore.skip(rel + x + '/')
                   and os.path.realpath(os.path.join(d, x)) not in seen]
        names += [rel + f for f in files if not f.startswith('.')]
        if len(names) > MAX_FILES:
            break
    return sorted(p for p in names if not ignore.skip(p))[:MAX_FILES]


def windows(lines, base=1, name=''):
    i = 0
    while i < max(len(lines), 1):
        seg = lines[i:i + WINDOW]
        if seg:
            yield name, base + i, base + i + len(seg) - 1, '\n'.join(seg)
        if i + WINDOW >= len(lines):
            break
        i += WINDOW - OVERLAP


def chunks(path, text):
    """A file's sections: (name, first line, last line, text)."""
    lines, ext = text.split('\n'), os.path.splitext(path)[1].lower()
    if len(lines) > 1 and lines[-1] == '':
        lines.pop()                        # the final newline ends the last line; it does not start another
    if ext == '.py':
        try:
            spans = []
            for node in ast.parse(text).body:
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    if isinstance(node, ast.ClassDef) and node.end_lineno - node.lineno > 120:   # a big class: its methods each
                        spans += [(node.name + '.' + s.name, s.lineno, s.end_lineno) for s in node.body
                                  if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef))]
                        spans.append((node.name, node.lineno, node.lineno + 30))
                    else:
                        spans.append((node.name, node.lineno, node.end_lineno))
            first = min([s[1] for s in spans], default=len(lines) + 1)
            if first > 1:
                spans.append(('(module)', 1, first - 1))
            for name, s, e in spans:
                seg = lines[s - 1:e]
                yield from (windows(seg, s, name) if len(seg) > 200 else [(name, s, e, '\n'.join(seg))])
            return
        except (SyntaxError, ValueError, RecursionError):
            pass
    if ext in ('.md', '.markdown', '.rst'):
        starts = [i for i, l in enumerate(lines) if re.match(r'#{1,6} ', l)]
        if starts:
            bounds = ([0] if starts[0] else []) + starts + [len(lines)]
            for a, b in zip(bounds, bounds[1:]):
                seg = lines[a:b]
                name = seg[0].lstrip('#').strip() if seg and seg[0].startswith('#') else '(head)'
                yield from (windows(seg, a + 1, name) if len(seg) > 120 else [(name, a + 1, b, '\n'.join(seg))])
            return
    yield from windows(lines)


SPLIT = re.compile(r'[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+')


def words(text):
    """Identifiers as their words: gatewaySetup, gateway_setup and gateway-setup all say "gateway setup"."""
    return ' '.join(m.group(0).lower() for m in SPLIT.finditer(text))


STOP = set('''a an and are as at be by can could did do does done for from get gets go goes has have how i in into is it
its me my of on or our out over should the their them then there these this to up us was we were what when where whether
which who why will with without would you your before between first each every most own some still such than that
until very'''.split())


def terms(q):
    out = []
    for w in re.findall(r'[A-Za-z0-9][A-Za-z0-9._-]*', q):
        for t in re.split(r'[._-]+', w.lower()):
            if t and t not in STOP and (len(t) > 2 or t.isdigit()) and t not in out:
                out.append(t)
    return out


class Lock:
    """One process at a time updates an index; the others go on reading what it has."""

    def __init__(self, path):
        self.path, self.fh = path, None

    def acquire(self):
        self.fh = open(self.path, 'a+')
        try:
            try:
                import fcntl
            except ImportError:                     # Windows
                import msvcrt
                self.fh.seek(0)
                msvcrt.locking(self.fh.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                fcntl.flock(self.fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except (OSError, ImportError):
            self.fh.close()
            self.fh = None
            return False

    def release(self):
        if self.fh:
            self.fh.close()
            self.fh = None


class Embedder:
    """Vectors from MiniLM through fastembed, loaded on first use and let go when unused. available() is False where
    fastembed is not installed: search is then by keywords only."""

    def __init__(self, model=MODEL, threads=None, cache=None):
        self.model_name = model
        self.threads = threads or min(8, os.cpu_count() or 1)     # one process gains nothing past about 8
        self.cache = cache or os.environ.get('CODEINDEX_MODELS') or os.path.join(os.path.expanduser('~'), '.local', 'share', 'agentic-works', 'codeindex', 'models')
        self.model, self.used = None, 0.0

    def available(self):
        try:
            import fastembed  # noqa: F401
            import numpy  # noqa: F401
            return True
        except ImportError:
            return False

    def _load(self):
        if self.model is None:
            from fastembed import TextEmbedding
            self.model = TextEmbedding(self.model_name, cache_dir=self.cache, threads=self.threads)
        self.used = time.time()
        return self.model

    def passages(self, texts):
        """Vectors for texts, normalized, in their order; batched by length, since a batch is padded to its longest."""
        import numpy as np
        m = self._load()
        order = sorted(range(len(texts)), key=lambda i: len(texts[i]))
        out = np.empty((len(texts), 0), dtype=np.float32)
        for k, v in enumerate(m.embed([texts[i] for i in order], batch_size=32)):
            if out.shape[1] == 0:
                out = np.empty((len(texts), len(v)), dtype=np.float32)
            out[order[k]] = v
        n = np.linalg.norm(out, axis=1, keepdims=True)
        return out / np.where(n == 0, 1, n)

    def query(self, text):
        import numpy as np
        v = np.array(list(self._load().embed([text])), dtype=np.float32)[0]
        return v / (np.linalg.norm(v) or 1)

    def unload(self, idle_s):
        if self.model is not None and time.time() - self.used > idle_s:
            self.model = None


class Index:
    """A tree's index: its keyword index (keywords.db, in its own folder) and its sections' vectors, in the machine's
    store (vectors.db), attached to each connection as `v`. A transaction that writes both writes the keyword index
    first, so that one holding the store never waits on a keyword index: no two writers each wait on the other.

    Making an Index writes nothing to a keyword index that is there (a new file gets its tables): the panel and the
    searches only read, and the daily mark (touch()) writes only its marks, to an index of this version. One of
    another version, or whose making was cut short, is made again by update(), under its lock: the indexer alone
    makes an index again."""

    def __init__(self, root, cache=None, embedder=None, store=None):
        self.root = os.path.realpath(root)
        self.dir = cache or cache_dir(self.root)
        os.makedirs(self.dir, mode=0o700, exist_ok=True)
        self.path = os.path.join(self.dir, 'keywords.db')
        self.store = store or store_path()
        self.embedder = embedder
        self.ignore = Ignore(self.root)
        self.progress = {'phase': 'idle', 'done': 0, 'total': 0}
        self._matrix = None                 # what _vectors() read last, and when
        self._counts = None                 # what counts() read last, and when
        self.count_reads = 0                # how many times counts() read the index
        if not os.path.exists(self.path):
            db = self._db()
            try:
                self._tables(db)
            finally:
                db.close()

    def _tables(self, db):
        """The keyword index's tables, where it has none yet."""
        # screened: the version of the credential rules a section was screened under
        db.executescript('''
            CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE IF NOT EXISTS files(path TEXT PRIMARY KEY, size INTEGER, mtime INTEGER, sha TEXT);
            CREATE TABLE IF NOT EXISTS sections(id INTEGER PRIMARY KEY, path TEXT, name TEXT, start INTEGER,
                                                end INTEGER, hash TEXT, screened INTEGER NOT NULL DEFAULT 0);
            CREATE INDEX IF NOT EXISTS sections_path ON sections(path);
            CREATE INDEX IF NOT EXISTS sections_hash ON sections(hash);
            CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(path, name, body, tokenize='porter unicode61'%s);
        ''' % (", content='', contentless_delete=1" if CONTENTLESS else ''))

    def _made(self, db):
        """At the start of an update, under its lock: the tables where a file cut short at its making has none, and an
        index of another version, or of none (its making cut short), made again."""
        self._tables(db)
        v = db.execute("SELECT value FROM meta WHERE key='version'").fetchone()
        if v is None or int(v[0]) != VERSION:
            # made again: not indexed until a pass of it is through
            db.executescript("DELETE FROM files; DELETE FROM sections; DELETE FROM fts; "
                             "DELETE FROM meta WHERE key = 'updated';")
            if v is None:
                self._take_in(db)
            # last: a keyword index whose making was cut short is made again, its vectors taken in again
            db.execute("INSERT OR REPLACE INTO meta VALUES ('root', ?)", (self.root,))
            db.execute("INSERT OR REPLACE INTO meta VALUES ('version', ?)", (str(VERSION),))
            db.commit()

    def _db(self):
        db = sqlite3.connect(self.path, timeout=30)
        _wal(db, 'main')
        db.execute('ATTACH DATABASE ? AS v', (self.store,))
        _open_store(db, 'v')
        return db

    def _take_in(self, db):
        """Today's index of this tree (VERSION 1's index.db, beside the new keyword index): the vectors of its sections
        screened under these rules go into the store at 8 bits, so that none is made again, and the store's generation
        moves, so that a copy holding its vectors in memory reads them. Without numpy none can be: they are made again
        where search by meaning runs. The file is left for the upkeep to delete, as an older version's tabs may still
        have it open."""
        old = os.path.join(self.dir, 'index.db')
        if not os.path.exists(old):
            return
        try:
            import numpy as np
        except ImportError:
            return
        now, n = int(time.time()), 0
        try:
            src = _read_only(old)
            try:
                if 'screened' not in [r[1] for r in src.execute('PRAGMA table_info(sections)')]:
                    return                   # from before the credential rules: screened under none
                got = src.execute('SELECT hash, model, vec FROM vectors WHERE hash IN '
                                  '(SELECT hash FROM sections WHERE screened >= ?)', (RULES,))
                while True:
                    part = got.fetchmany(4096)
                    if not part:
                        break
                    for size in {len(r[2]) for r in part}:      # a model's vectors are all of one size
                        rows = [r for r in part if len(r[2]) == size]
                        q, scales = to_int8(np.frombuffer(b''.join(r[2] for r in rows), np.float32).reshape(len(rows), -1))
                        new = [(h, model, q[i].tobytes(), float(scales[i]), now, RULES)
                               for i, (h, model, _) in enumerate(rows)]
                        n += db.executemany('INSERT OR IGNORE INTO v.vectors VALUES (?,?,?,?,?,?)', new).rowcount
            finally:
                src.close()
            if n:
                _bump(db, 'v')
            db.commit()
        except (sqlite3.Error, ValueError):
            db.rollback()                    # an index that cannot be read: nothing is taken from it

    def generation(self, db=None, schema='main'):
        """How many times the tree's sections have changed; with schema 'v', the store's vectors, any tree's."""
        own = db is None
        db = db or self._db()
        try:
            return _generation(db, schema)
        finally:
            if own:
                db.close()

    def _section_text(self, path, name, lines, s, e):
        return (f'{path} :: {name}\n' + '\n'.join(lines[s - 1:e]))[:MAX_CHARS]

    def update(self, wait_s=0.0, should_yield=None):
        """Bring the keyword index up to date with the tree. Returns what changed, or None when another process holds
        the update, which then has it in hand; `wait_s` is how long to wait for it first. `should_yield` is asked before
        each file (a search wants the thread): when it says yes, what is done is kept, the files not reached stay as
        they were (they are not dropped as gone), and the result says `yielded`. Only a pass that did not yield is
        stamped `updated`: until one has, the copy is not indexed yet. An index of another version, or one whose
        making was cut short, is made again first (the class's note)."""
        lock = Lock(os.path.join(self.dir, 'update.lock'))
        until = time.time() + wait_s
        while not lock.acquire():
            if time.time() >= until:
                return None
            time.sleep(0.05)
        try:
            db = self._db()
            self._made(db)
            self.ignore = Ignore(self.root)
            names = [] if self.ignore.off else list_files(self.root, self.ignore)
            known = {p: (s, m, h) for p, s, m, h in db.execute('SELECT path, size, mtime, sha FROM files')}
            # a file with a section put in under older rules (an older version's) is read again, whatever its size and
            # time say
            unscreened = {p for (p,) in db.execute('SELECT DISTINCT path FROM sections WHERE screened < ?', (RULES,))}
            seen, changed, removed, gone, confirmed = set(), 0, 0, set(), set()
            yielded = False
            self.progress = {'phase': 'keywords', 'done': 0, 'total': len(names)}
            for n, rel in enumerate(names):
                if should_yield and should_yield():
                    yielded = True
                    break
                self.progress['done'] = n
                full = os.path.join(self.root, rel)
                try:
                    st = os.stat(full)
                except OSError:
                    continue
                if not os.path.isfile(full) or st.st_size > MAX_BYTES:
                    continue
                old = known.get(rel) if rel not in unscreened else None
                if old and old[0] == st.st_size and old[1] == st.st_mtime_ns:
                    seen.add(rel)
                    continue
                try:
                    with open(full, 'rb') as f:
                        raw = f.read()
                    text = raw.decode('utf-8')
                except (OSError, UnicodeDecodeError):
                    continue                                  # not text: left out, and dropped if it was in
                seen.add(rel)
                sha = hashlib.sha256(raw).hexdigest()
                if old and old[2] == sha:
                    db.execute('UPDATE files SET size=?, mtime=? WHERE path=?', (st.st_size, st.st_mtime_ns, rel))
                    continue
                lines = text.split('\n')
                # the file as it was indexed: its older sections are screened again from its lines
                gone |= self._drop(db, rel, lines=lines if rel in known and known[rel][2] == sha else None)
                for name, s, e, body in chunks(rel, text):
                    if not body.strip() or credential(body):   # a section that holds a credential is not indexed
                        continue
                    h = hashlib.sha256(self._section_text(rel, name, lines, s, e).encode()).hexdigest()[:32]
                    cur = db.execute('INSERT INTO sections(path, name, start, end, hash, screened) VALUES (?,?,?,?,?,?)',
                                     (rel, name, s, e, h, RULES))
                    db.execute('INSERT INTO fts(rowid, path, name, body) VALUES (?,?,?,?)',
                               (cur.lastrowid, words(rel), words(name) + ' ' + name, body + '\n' + words(body)))
                    if rel in unscreened:
                        confirmed.add(h)
                db.execute('INSERT OR REPLACE INTO files VALUES (?,?,?,?)', (rel, st.st_size, st.st_mtime_ns, sha))
                changed += 1
                if changed % 200 == 0:
                    db.commit()
            for rel in set(known) - seen if not yielded else ():
                gone |= self._drop(db, rel, secret=secret_name(rel))
                db.execute('DELETE FROM files WHERE path=?', (rel,))
                removed += 1
            if changed or removed:
                _bump(db)
            if not yielded:         # a copy counts as indexed once a pass of it is through (note 206, Building it)
                db.execute("INSERT OR REPLACE INTO meta VALUES ('updated', ?)", (str(int(time.time())),))
            # the store last, held briefly (the class's note). A crash before the commit leaves vectors of older rules
            # behind, which finish_rescreen() deletes
            if confirmed:
                # sections screened again under these rules: their vectors are confirmed, whichever copy made them
                db.executemany('UPDATE v.vectors SET rules=? WHERE hash=? AND rules<?', [(RULES, h, RULES) for h in confirmed])
            if gone:
                # credential text went: its vectors, every model's, at once, overwritten in place; and the keyword
                # index's files are to be rewritten. The store keeps every other vector, other copies' among them:
                # those no section has confirmed under these rules (as an older version made one of a token cache's
                # each time the cache was rewritten) go in finish_rescreen()
                db.executemany('DELETE FROM v.vectors WHERE hash=?', [(h,) for h in gone])
                _bump(db, 'v')
                db.execute("INSERT OR REPLACE INTO meta VALUES ('wipe', '1')")
            db.commit()
            if db.execute("SELECT 1 FROM meta WHERE key='wipe'").fetchone():
                self.wipe(db)
            db.close()
            self.progress = {'phase': 'idle', 'done': 0, 'total': 0}
            return {'files': len(seen), 'changed': changed, 'removed': removed, **({'yielded': True} if yielded else {})}
        finally:
            lock.release()

    def _drop(self, db, rel, secret=False, lines=None):
        """A file's sections out of the index. Returns the hashes of those whose text held a credential, every one of
        them for a file whose name says it holds secrets. A section put in under these rules held none; one put in before
        them is screened here, before it goes: from the file's `lines` when the file is as it was indexed, else from the
        text the index keeps. Where it keeps none, the section counts as having held one."""
        gone = set()
        for i, h, s, e, screened in db.execute('SELECT id, hash, start, end, screened FROM sections WHERE path=?', (rel,)).fetchall():
            if secret:
                gone.add(h)
            elif screened < RULES:
                if lines is not None:
                    text = '\n'.join(lines[s - 1:e])
                else:                                 # no row, or no text in it (an index without content)
                    body = db.execute('SELECT body FROM fts WHERE rowid=?', (i,)).fetchone()
                    text = body[0] if body else None
                if text is None or credential(text):
                    gone.add(h)
            db.execute('DELETE FROM fts WHERE rowid=?', (i,))
        db.execute('DELETE FROM sections WHERE path=?', (rel,))
        return gone

    def wipe(self, db):
        """The keyword index's files rewritten once credential text has been dropped from it: a deleted row's text (its
        words, where the index keeps no text) stays in the search table's segments until they are merged, and in the
        file's free pages until it is rewritten. The store is never rewritten: its deleted vectors were overwritten in
        place. Done once both journals are written back and emptied too, which another process reading at that moment
        holds up: until then the mark stays, and the next update, in any process, does it again. True once done."""
        try:
            db.execute("INSERT INTO fts(fts) VALUES('optimize')")
            db.commit()
            db.execute('VACUUM main')
            db.execute('PRAGMA busy_timeout = %d' % WIPE_WAIT_MS)
            if any([db.execute('PRAGMA %s.wal_checkpoint(TRUNCATE)' % s).fetchone()[0] for s in ('main', 'v')]):
                return False
            db.execute("DELETE FROM meta WHERE key='wipe'")
            db.commit()
            return True
        except sqlite3.Error:
            return False

    def embed_missing(self, batch=512, should_yield=None):
        """Vectors for the sections that have none yet in the store, from the embedding model; None when another process
        holds the update. `should_yield` is asked before each batch: when it says yes, the run stops there, and the next
        goes on from it. A section whose text is unchanged keeps its vector, wherever in the tree it has moved and
        whichever copy of the tree made it."""
        if not self.embedder or not self.embedder.available():
            return 0
        lock = Lock(os.path.join(self.dir, 'embed.lock'))   # its own: a keyword update never waits behind minutes of embedding
        if not lock.acquire():
            return None
        try:
            db = self._db()
            model = self.embedder.model_name
            todo = db.execute('''SELECT s.path, s.name, s.start, s.end, s.hash FROM sections s
                                 LEFT JOIN v.vectors x ON x.hash = s.hash AND x.model = ?
                                 WHERE x.hash IS NULL GROUP BY s.hash''', (model,)).fetchall()
            self.progress = {'phase': 'meaning', 'done': 0, 'total': len(todo)}
            src, done = {}, 0
            for k in range(0, len(todo), batch):
                if should_yield and should_yield():
                    break
                part, texts = [], []
                for path, name, s, e, h in todo[k:k + batch]:
                    if path not in src:
                        try:
                            with open(os.path.join(self.root, path), encoding='utf-8') as f:
                                src[path] = f.read().split('\n')
                        except (OSError, UnicodeDecodeError):
                            src[path] = None
                    if src[path] is None:
                        continue
                    t = self._section_text(path, name, src[path], s, e)
                    if hashlib.sha256(t.encode()).hexdigest()[:32] != h:
                        continue                          # the file changed since: the next update redoes it
                    if secret_name(path) or credential(t):
                        continue                          # an older version's section: the next update drops it
                    part.append(h)
                    texts.append(t)
                if texts:
                    q, scales = to_int8(self.embedder.passages(texts))
                    now = int(time.time())
                    db.executemany('INSERT OR REPLACE INTO v.vectors VALUES (?,?,?,?,?,?)',
                                   [(h, model, q[i].tobytes(), float(scales[i]), now, RULES) for i, h in enumerate(part)])
                    _bump(db, 'v')
                    db.commit()                           # the store's own transaction (the class's note), then the copy's
                    _bump(db)
                    db.commit()
                done += len(todo[k:k + batch])
                self.progress['done'] = done
            db.close()
            self.progress = {'phase': 'idle', 'done': 0, 'total': 0}
            return done
        finally:
            lock.release()

    def touch(self, now=None):
        """Marks the vectors this copy's sections have, for its model, used: once a day, so that the store's upkeep
        (sweep) knows which no copy has wanted for a long time. How many were marked; none within the day, and none on
        an index of another version, which only the indexer's update makes again. Only vectors not marked since the start of
        now's UTC day: a copy sharing a section with another, marked earlier that day, passes over it."""
        now = int(now if now is not None else time.time())
        db = self._db()
        try:
            meta = dict(db.execute("SELECT key, value FROM meta WHERE key IN ('version', 'touched')").fetchall())
            last = meta.get('touched')
            if meta.get('version') != str(VERSION) or (last and now - int(last) < 86400):
                return 0
            # the keyword index first (the class's note): waiting on it, the mark holds nothing of the store
            db.execute("INSERT OR REPLACE INTO meta VALUES ('touched', ?)", (str(now),))
            n = db.execute('UPDATE v.vectors SET used=? WHERE model=? AND used < ? AND hash IN (SELECT hash FROM sections)',
                           (now, self.embedder.model_name if self.embedder else MODEL, now - now % 86400)).rowcount
            db.commit()
            return n
        finally:
            db.close()

    def counts(self):
        """What the keyword index holds: files, sections, sections with a vector for the model, when last indexed. Read
        again only when the keyword index's generation (or its `updated` mark) changed, or the store's, that at most
        once a minute, as _vectors; count_reads counts the reads."""
        model = self.embedder.model_name if self.embedder else MODEL
        db = self._db()
        try:
            gen, store_gen = self.generation(db), self.generation(db, 'v')
            updated = db.execute("SELECT value FROM meta WHERE key='updated'").fetchone()
            updated = int(updated[0]) if updated else None
            c = self._counts
            if (c and c['model'] == model and c['gen'] == gen and c['updated'] == updated
                    and (c['store_gen'] == store_gen or time.time() - c['at'] < REREAD_S)):
                return dict(c['value'])
            files = db.execute('SELECT COUNT(*) FROM files').fetchone()[0]
            sections = db.execute('SELECT COUNT(*) FROM sections').fetchone()[0]
            vectors = db.execute('SELECT COUNT(*) FROM ' + WITH_VECTORS, (model,)).fetchone()[0]
        finally:
            db.close()
        value = {'files': files, 'sections': sections, 'vectors': vectors, 'updated': updated}
        self.count_reads += 1
        self._counts = {'model': model, 'gen': gen, 'store_gen': store_gen, 'updated': updated, 'at': time.time(),
                        'value': value}
        return dict(value)

    def keywords(self, query, k=8, unvectored=False):
        """BM25 over sections, the path and the section's name weighted above its text; a file by its best section.
        With `unvectored`, only the sections that have no vector yet for the embedder's model."""
        ts = terms(query)
        if not ts:
            return []
        args, only = [' OR '.join('"' + t + '"' for t in ts)], ''
        if unvectored:
            only = ' AND NOT EXISTS (SELECT 1 FROM v.vectors x WHERE x.hash = s.hash AND x.model = ?)'
            args.append(self.embedder.model_name if self.embedder else MODEL)
        db = self._db()
        try:
            rows = db.execute('''SELECT s.path, s.start, s.end, s.name, bm25(fts, 2.0, 3.0, 1.0) AS r
                                 FROM fts JOIN sections s ON s.id = fts.rowid WHERE fts MATCH ?''' + only +
                              ' ORDER BY r LIMIT 2000', args).fetchall()
        finally:
            db.close()
        best = {}
        for path, s, e, name, r in rows:
            if path not in best:
                best[path] = {'path': path, 'start': s, 'end': e, 'name': name, 'score': round(-r, 2)}
                if len(best) == k:
                    break
        return list(best.values())

    def _vectors(self):
        """The sections that have vectors, as one 8-bit matrix with a scale a row. Read again when the copy has changed;
        when only the store has (another copy added vectors, some maybe for sections this one shares), once a minute."""
        import numpy as np
        model = self.embedder.model_name
        db = self._db()
        try:
            gen, store_gen = self.generation(db), self.generation(db, 'v')
            c = self._matrix
            if c and c['model'] == model and c['gen'] == gen and (c['store_gen'] == store_gen or time.time() - c['at'] < REREAD_S):
                return c['m'], c['scales'], c['rows']
            got = db.execute('SELECT s.path, s.start, s.end, s.name, x.vec, x.scale FROM ' + WITH_VECTORS,
                             (model,)).fetchall()
        finally:
            db.close()
        rows = [g[:4] for g in got]
        m = np.frombuffer(b''.join(g[4] for g in got), dtype=np.int8).reshape(len(got), -1) if got else np.zeros((0, 1), np.int8)
        scales = np.array([g[5] for g in got], np.float32)
        self._matrix = {'model': model, 'gen': gen, 'store_gen': store_gen, 'at': time.time(), 'm': m, 'scales': scales, 'rows': rows}
        return m, scales, rows

    def meaning(self, query, k=8):
        """Cosine similarity of the query's vector to every section's, from their 8-bit values and scales, a block of rows
        at a time; a file by its best section."""
        import numpy as np
        m, scales, rows = self._vectors()
        if not rows:
            return []
        q = self.embedder.query(query)
        sims = np.concatenate([(m[i:i + SCORE_ROWS].astype(np.float32) @ q) * scales[i:i + SCORE_ROWS]
                               for i in range(0, len(rows), SCORE_ROWS)])
        best = {}
        for i in np.argsort(-sims)[:4000]:
            path, s, e, name = rows[i]
            if path not in best:
                best[path] = {'path': path, 'start': s, 'end': e, 'name': name, 'score': round(float(sims[i]), 2)}
                if len(best) == k:
                    break
        return list(best.values())

    def search(self, query, k=8):
        """By meaning once most sections have vectors, else by keywords. Returns (mode, results). By meaning, up to two
        keyword hits from the sections still without vectors follow, marked `unvectored`: search by meaning cannot see
        them, and they are the newest (note 206, Ahead of the queue)."""
        c = self.counts()
        if self.embedder and self.embedder.available() and c['sections'] and c['vectors'] >= 0.9 * c['sections']:
            hits = self.meaning(query, k)
            if c['vectors'] < c['sections']:
                paths = {h['path'] for h in hits}
                hits += [dict(h, unvectored=True) for h in self.keywords(query, k, unvectored=True) if h['path'] not in paths][:2]
            return 'meaning', hits
        return 'keywords', self.keywords(query, k)


def open_index(root, embedder=None):
    """A tree's index once its keyword index is built, else None: nothing is made, not even its folder."""
    d = cache_dir(root, create=False)
    return Index(root, cache=d, embedder=embedder) if os.path.exists(os.path.join(d, 'keywords.db')) else None


def indexed(root):
    """Whether a copy counts as indexed (note 206, Building it): a keyword pass of it by this version of the indexer
    has finished without giving way (update() stamps `updated` only then). Until then the indexer is making it, and no
    search answers from it: not from a part of it, nor from an index of another version. Read only: nothing is made."""
    path = os.path.join(cache_dir(root, create=False), 'keywords.db')
    if not os.path.exists(path):
        return False
    try:
        db = _read_only(path)
        try:
            meta = dict(db.execute("SELECT key, value FROM meta WHERE key IN ('updated', 'version')").fetchall())
        finally:
            db.close()
    except sqlite3.Error:
        return False
    return 'updated' in meta and meta.get('version') == str(VERSION)


def counts(root, model=MODEL):
    """What a copy's keyword index holds, as Index.counts() says it, read only and without an Index (the panel's poll,
    beside the indexer): its files and sections, those of its sections with a vector for `model` (0 with no store yet),
    and when its last whole pass ended. An index of another version, or not yet indexed, is read as it is. None when
    there is none, or it cannot be read. Nothing is made."""
    path = os.path.join(cache_dir(root, create=False), 'keywords.db')
    if not os.path.exists(path):
        return None
    try:
        db = _read_only(path)
        try:
            files = db.execute('SELECT COUNT(*) FROM files').fetchone()[0]
            sections = db.execute('SELECT COUNT(*) FROM sections').fetchone()[0]
            updated = db.execute("SELECT value FROM meta WHERE key='updated'").fetchone()
            try:
                store = os.path.join(base_dir(create=False), 'vectors.db')
                db.execute('ATTACH DATABASE ? AS v', (pathlib.Path(os.path.abspath(store)).as_uri() + '?mode=ro',))
                vectors = db.execute('SELECT COUNT(*) FROM ' + WITH_VECTORS, (model,)).fetchone()[0]
            except sqlite3.Error:
                vectors = 0                       # no store yet, or one that cannot be read
        finally:
            db.close()
        return {'files': files, 'sections': sections, 'vectors': vectors,
                'updated': int(updated[0]) if updated else None}
    except (sqlite3.Error, ValueError):
        return None


def finish_rescreen(store=None):
    """Once no tree's keyword index holds a section screened under older rules, the vectors no section has confirmed
    under these go: an older version's, and those whose sections went before they were screened again. How many."""
    base = base_dir()
    for name in os.listdir(base):
        p = os.path.join(base, name, 'keywords.db')
        if not os.path.exists(p):
            continue
        try:
            db = _read_only(p)
            try:
                if db.execute('SELECT 1 FROM sections WHERE screened < ? LIMIT 1', (RULES,)).fetchone():
                    return 0
            finally:
                db.close()
        except sqlite3.Error:
            continue                                  # one still being made, or that cannot be read: it holds none
    db = sqlite3.connect(store or store_path(), timeout=30)
    try:
        _open_store(db, 'main')
        n = db.execute('DELETE FROM vectors WHERE rules < ?', (RULES,)).rowcount
        if n:
            _bump(db)
        db.commit()
        return n
    finally:
        db.close()


KEEP_S = 30 * 86400             # a vector no copy has used for this long goes; and an older index.db whose vectors
                                # were not taken in, unwritten this long
OLD_S = 86400                   # an older version's index.db, unwritten this long, goes once its vectors are taken in


def sweep(store=None, now=None, keep_s=KEEP_S, limit=500):
    """Deletes up to `limit` vectors no copy has used for `keep_s`, the oldest first, overwritten in place (secure
    delete): the store is never rewritten. How many."""
    cut = int(now if now is not None else time.time()) - keep_s
    db = sqlite3.connect(store or store_path(), timeout=30)
    try:
        _open_store(db, 'main')
        n = db.execute('DELETE FROM vectors WHERE (hash, model) IN '
                       '(SELECT hash, model FROM vectors WHERE used < ? ORDER BY used LIMIT ?)', (cut, limit)).rowcount
        if n:
            _bump(db)
        db.commit()
        return n
    finally:
        db.close()


def indexes():
    """The folders under base_dir() that hold an index: (folder, root) for a keyword index, root being the tree it
    was made for (None while it is being made, or cannot be read); (folder, None) for one with only an older
    version's index.db."""
    base, out = base_dir(), []
    for name in sorted(os.listdir(base)):
        d, kw = os.path.join(base, name), os.path.join(base, name, 'keywords.db')
        if os.path.exists(kw):
            root = None
            try:
                db = _read_only(kw)
                try:
                    r = db.execute("SELECT value FROM meta WHERE key='root'").fetchone()
                    root = r[0] if r else None
                finally:
                    db.close()
            except sqlite3.Error:
                pass
            out.append((d, root))
        elif os.path.exists(os.path.join(d, 'index.db')):
            out.append((d, None))
    return out


def _remove(d, name):
    """A database file with its journals. True if one was there."""
    found = False
    for suffix in ('', '-wal', '-shm'):
        try:
            os.unlink(os.path.join(d, name + suffix))
            found = True
        except OSError:
            pass
    return found


def remove_index(root, wait_s=2.0):
    """Deletes a copy's keyword index and its journals under its update.lock, waiting up to wait_s for it, then its
    folder if only lock files are left. False when the lock stayed held (nothing deleted); True otherwise."""
    d = cache_dir(root, create=False)
    if not os.path.isdir(d):
        return True
    lock, until = Lock(os.path.join(d, 'update.lock')), time.monotonic() + wait_s
    while not lock.acquire():
        if time.monotonic() >= until:
            return False
        time.sleep(0.05)
    try:
        _remove(d, 'keywords.db')
    finally:
        lock.release()
    try:
        left = os.listdir(d)
        if all(f.endswith('.lock') for f in left):
            for f in left:
                os.unlink(os.path.join(d, f))
            os.rmdir(d)
    except OSError:
        pass
    return True


def _stamped(d):
    """Whether the keyword index in folder d carries a version: its making is through, and took in the vectors of the
    older index.db beside it (Index._made)."""
    try:
        db = _read_only(os.path.join(d, 'keywords.db'))
        try:
            return db.execute("SELECT 1 FROM meta WHERE key='version'").fetchone() is not None
        finally:
            db.close()
    except sqlite3.Error:
        return False


def tidy(now=None, old_s=OLD_S, keep_s=KEEP_S):
    """Deletes the keyword index of each tree that is gone, and each older version's index.db (with its journals) that
    nothing has written for `old_s` where a keyword index carrying a version stands beside it (its making took the
    vectors in), else for `keep_s`: a copy not opened since the update keeps them until it is, a month at most. A
    folder left with only its lock files goes too. How many indexes it deleted."""
    now = now if now is not None else time.time()
    n = 0
    for d, root in indexes():
        taken = _stamped(d)             # asked before a gone tree's keyword index goes: its making took them in
        if root is not None and not os.path.exists(root):
            n += _remove(d, 'keywords.db')
        old = os.path.join(d, 'index.db')
        if os.path.exists(old):
            try:
                written = max(os.stat(old + s).st_mtime for s in ('', '-wal', '-shm') if os.path.exists(old + s))
            except OSError:
                continue
            if now - written >= (old_s if taken else keep_s):
                n += _remove(d, 'index.db')
        try:
            left = os.listdir(d)
            if left and all(f.endswith('.lock') for f in left):
                for f in left:
                    os.unlink(os.path.join(d, f))
                left = []
            if not left:
                os.rmdir(d)
        except OSError:
            pass
    return n


def summary(index):
    c = index.counts()
    return dict(c, root=index.root, index=index.dir, model=index.embedder.model_name if index.embedder else None,
                meaning=bool(index.embedder and index.embedder.available()), off=index.ignore.off,
                ignore=index.ignore.patterns, progress=index.progress)


def main(root='.'):
    """Build or bring a tree's index up to date once, vectors included where the model is installed; what is there."""
    ix = Index(root, embedder=Embedder())
    t = time.time()
    return {'update': ix.update(), 'embedded': ix.embed_missing(), 'seconds': round(time.time() - t, 1), **summary(ix)}


if __name__ == '__main__':     # python3 indexer.py <root>
    import sys
    print(json.dumps(main(sys.argv[1] if len(sys.argv) > 1 else '.'), indent=1))
