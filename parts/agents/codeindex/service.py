#!/usr/bin/env python3
"""The codebase search service, one per machine (design: docs/notes/206-codebase-search-across-repos.md, Building it).

usage: service.py [--version V] [--idle S]

It holds <base>/service.lock (base: ~/.cache/codebase-index/, or CODEINDEX_CACHE), whose file names its process and
version, and owns the indexer (indexing.Indexer), the one thread that writes every index. It answers searches over
<base>/service.sock, the user's alone, a thread a connection, at normal priority with an embedding model of its own.
One JSON object a line each way:

    {"op": "ping"}                                   ->  {"ok": true, "version": V, "pid": P}
    {"op": "search", "roots": [...], "query": q, "k": k | null, "folder": f | null}  ->  {"text": ...}
        (with "here", the tab's absolute folder, and "repo": a name, its own repository answers first, then the best of
        the others: across.py; "roots" is then not needed)
    {"op": "status", "roots": [...]}                 ->  {"text": ...}
    {"op": "totals"}                                 ->  {"meaning": bool, "totals": {"repositories": {...}} | null}
        (the index panel's totals, note 206: the copies kept up to date and those indexed, their files, sections and
        vectors, those searched by meaning and those set aside, and the copies switched off; null before a world)
    {"op": "stop"}                                   ->  {"ok": true}, then a clean stop

A search or status that fails answers {"text": "codebase_search failed: ...", "error": true}; a request it cannot
take, {"error": why}. The tabs' servers pass either on to the agent as an error.

It indexes the folders the windows name, a file each in <base>/windows/, and those searched lately; it stops once
neither has wanted it for 10 minutes, when asked to (a newer version asks, then ends it if it has not), and on SIGTERM
or SIGHUP. A stop is never counted as a death of the copy being indexed (indexing.Indexer).

Once it holds the lock it keeps its log, <base>/service.log, the user's alone: each start and stop, with its version
and why it stopped, and what failed (indexing.log). Never a query, a file's text or a section's. Past 1 MiB the log is
moved to service.log.1.

Standard library only: the embedding model only through indexer.Embedder.
"""
import argparse
import json
import os
import re
import signal
import socket
import stat
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import indexing  # noqa: E402
from scope import World, read_switches  # noqa: E402
from indexer import MODEL, Embedder, Ignore, Index, Lock, base_dir, cache_dir, counts, indexed, summary  # noqa: E402

IDLE_S = 600                # the service stops this long after the last window's file and the last search
SCOPE_STALE_S = 180         # a window's file not rewritten for this long no longer counts
UNLOAD_S = 600              # the searches' model, and a copy's vectors held in memory, let go after this long unused
CLIENT_S = 30.0             # a connection silent this long is closed: a client that hangs holds only its own thread
DRAIN_S = 5.0               # at a stop, how long the requests being answered are waited for
MAX_LINE = 1 << 20          # a request is a line no longer than this
FILES = 4096                # files it may have open at once, at least: one a copy whose vectors file a search has mapped
PAUSED = {'battery': '; indexing paused: on battery', 'disk': '; indexing paused: under 2 GiB free',
          'user': '; indexing paused by the user',      # from the footer's index panel, or the status bar
          'switches': '; indexing paused: the search switches cannot be read'}
SET_ASIDE = 'set aside: it stopped the indexer twice'
LEFT_OUT = ('credentials (key and token files by name, and any section that holds one), lockfiles, binaries, '
            'files over 256 KB and what git ignores.')


def own_version(here=HERE):
    """Agentic Works' version, so that the tabs' servers, the service, the windows (ownVersion in src/codeIndex.js, the
    same rule) and a search set up outside Agentic Works agree: that of the nearest package.json above the code (`here`,
    codeindex/) whose name is agentic-works, the extension's own manifest (at the repository's root, and at the
    installed extension's); where there is none (a build of the part alone), the part's own, beside codeindex/; '0' when
    neither can be read."""
    def read(path):
        try:
            with open(path, encoding='utf-8') as f:
                j = json.load(f)
        except (OSError, ValueError):
            return None
        return j if isinstance(j, dict) else None

    def version(j):
        v = j.get('version') if j else None
        return v if isinstance(v, str) and v else None
    d = os.path.abspath(here)
    while True:
        j = read(os.path.join(d, 'package.json'))
        if j and j.get('name') == 'agentic-works':
            if version(j):
                return version(j)
            break
        if os.path.dirname(d) == d:
            break
        d = os.path.dirname(d)
    return version(read(os.path.join(os.path.dirname(os.path.abspath(here)), 'package.json'))) or '0'


def newer(a, b):
    """Whether version a is newer than b, by the numbers in each, left to right (0.10.0 is newer than 0.9.9); a number
    one of them lacks counts as 0."""
    x, y = ([int(n) for n in re.findall(r'\d+', str(v))] for v in (a, b))
    n = max(len(x), len(y))
    return x + [0] * (n - len(x)) > y + [0] * (n - len(y))


def ordinal(n):
    """1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, ..."""
    return '%d%s' % (n, 'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th'))


def default_k(n):
    """How many files a search over n folders gives unless asked: more than two compete, and five is thin."""
    return 8 if n > 2 else 5


def _alive(pid):
    """Whether a process of this pid is running."""
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except PermissionError:
        return True                 # another user's
    except (OSError, OverflowError):
        return False
    return True


_log = indexing._log        # what failed, in the service's log (service.log, once it holds its lock); it goes on


def windows(base, now=None):
    """The windows that want the service: the files in <base>/windows/ written within SCOPE_STALE_S whose window's
    process is alive, each its JSON with 'id', its name without .json. The others are deleted; one being written (a
    file that is no window's yet, or JSON not yet whole) is left until it is whole, or stale."""
    now = time.time() if now is None else now
    folder = os.path.join(base, 'windows')
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return []
    out = []
    for name in names:
        path = os.path.join(folder, name)
        try:
            st = os.stat(path)
        except OSError:
            continue
        if not stat.S_ISREG(st.st_mode):
            continue
        if now - st.st_mtime < SCOPE_STALE_S:
            if not name.endswith('.json') or name.startswith('.'):
                continue
            try:
                with open(path, encoding='utf-8') as f:
                    w = json.load(f)
            except (OSError, ValueError):
                continue
            if isinstance(w, dict) and _alive(w.get('pid')):
                out.append(dict(w, id=name[:-len('.json')]))
                continue
        try:
            os.unlink(path)
        except OSError:
            pass                    # gone already: another reader took it
    return out


def scope(base, searched, now=None):
    """What the indexer keeps up to date: the roots of a World made from the live windows (the copies on, and the
    copies searched within IDLE_S that are not off), sorted; and the most threads a window asks for, 1 to 8, 1 with no
    window."""
    now = time.time() if now is None else now
    w = World.make(windows(base, now), read_switches(), searched, now, IDLE_S)
    return w.roots, w.threads


def _ask(path, req, timeout=2.0):
    """One request to a service's socket, and its answer; None when none comes."""
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(timeout)
            s.connect(path)
            s.sendall((json.dumps(req) + '\n').encode())
            got = b''
            while not got.endswith(b'\n'):
                chunk = s.recv(65536)
                if not chunk:
                    return None
                got += chunk
        return json.loads(got)
    except (OSError, ValueError):
        return None


class _Folder:
    """A root a request names: as given, its real path, the name it goes by, and why it cannot be searched, if so."""

    def __init__(self, root):
        self.root, self.real = root, os.path.realpath(root)
        self.name = os.path.basename(root.rstrip(os.sep)) or root
        self.error = ('not an absolute path' if not os.path.isabs(root) else
                      None if os.path.isdir(root) else 'no such folder')


def _set_aside(folders, many):
    """What a search says of copies set aside before a pass of them was through: failed, not being built."""
    return 'Search is set aside for %s: it stopped the indexer twice.' % (
        ', '.join(f.name for f in folders) if many else 'this repository')


def _folders(roots):
    """The roots a request names, each once (by real path); two of one name told apart by their paths."""
    seen, out = set(), []
    for r in roots:
        f = _Folder(r)
        if f.real not in seen:
            seen.add(f.real)
            out.append(f)
    names = [f.name for f in out]
    for f in out:
        if names.count(f.name) > 1:
            f.name = f.root
    return out


class Service:
    """The machine's search service (note 206, Building it): its lock held, its indexer owned, searches answered on its
    socket, a thread a connection. The searches have an embedding model of their own, at normal priority, so that a
    search never waits on the indexer's; it, and the copies' indexes with their vectors in memory, are let go after
    UNLOAD_S unused. Nothing starts until serve()."""

    def __init__(self, version, idle_s=IDLE_S, poll_s=5.0, recheck_s=30.0, base=None, indexer=None, embedder=None):
        self.version, self.idle_s, self.poll_s = version, idle_s, poll_s
        self.base = base or base_dir()
        self.sock = os.path.join(self.base, 'service.sock')
        self.indexer = indexer if indexer is not None else indexing.Indexer(self.base, version, poll_s=poll_s,
                                                                            recheck_s=recheck_s)
        self.embedder = embedder if embedder is not None else Embedder()
        self._lock = threading.Lock()
        self._answered = threading.Condition(self._lock)
        self._busy = 0                  # requests being answered, their answers not yet sent
        self._indexes = {}              # a copy (its real path): [its Index, when last used]
        self._searched = {}             # a copy: when it was last searched
        self._wanted = time.time()      # when a window's file was last seen, or the service started
        self._stopping = False          # a plain flag: a signal handler sets it, and must take no lock
        self.world = None               # the last World a poll made
        self._unread = False            # the switches could not be read at the last poll
        self._why = None                # why it stops, for its log: idle, asked, or the signal's name

    # ---- the process

    def serve(self):
        """The service, until it stops: 0 then, and when another service keeps the lock; 1 when the socket cannot be
        made. Once it holds the lock, its stderr is its log, <base>/service.log (indexing.log_to): its start, its stop
        and why, and what failed; a start that gives way writes nothing there."""
        os.makedirs(self.base, mode=0o700, exist_ok=True)
        meaning = bool(self.embedder.available())       # first: the lock's file is written as soon as it is taken
        lock = self._take_lock()
        if lock is None:
            return 0
        self._wanted = time.time()
        if threading.current_thread() is threading.main_thread():
            for sig in (signal.SIGTERM, signal.SIGHUP):
                signal.signal(sig, self._on_signal)
        self._write_lock(lock, meaning)
        indexing.log_to(os.path.join(self.base, 'service.log'))
        indexing.log('service %s started: pid %d, search by meaning %s' % (
            self.version, os.getpid(), 'installed' if meaning else 'not installed'))
        try:
            srv = self._listen()
        except OSError as e:
            _log('making the socket', e)
            indexing.log('service %s stopped: no socket' % self.version)
            lock.release()
            return 1
        try:
            self._poll()                                # the copies wanted are named before the indexer starts
            self.indexer.start()
            due = time.monotonic() + self.poll_s
            while not self._stopping:
                if time.monotonic() >= due:
                    self._poll()
                    due = time.monotonic() + self.poll_s
                    if self._stopping:
                        break
                srv.settimeout(min(1.0, max(0.01, due - time.monotonic())))
                try:
                    conn, _ = srv.accept()
                except socket.timeout:
                    continue
                except OSError as e:                    # out of file descriptors, say: again a moment later
                    _log('accepting a connection', e)
                    time.sleep(0.5)
                    continue
                try:
                    threading.Thread(target=self._client, args=(conn,), name='client', daemon=True).start()
                except RuntimeError as e:               # no thread to be had: this connection goes, the service stays
                    _log("a connection's thread", e)
                    conn.close()
        finally:
            self._stop(lock, srv)
        return 0

    def _on_signal(self, signum, frame):
        self._why = self._why or signal.Signals(signum).name
        self._stopping = True

    def _take_lock(self):
        """service.lock, taken without waiting, or None. The service holding it is known by the lock's file, read again
        for up to a second while it names no running process (its holder writes it just after taking the lock), else
        by a ping. One of an older version is asked to stop, and the lock taken once it lets go, waiting up to 10
        seconds; then it is sent SIGTERM, and SIGKILL 5 seconds later. One of the same or a newer version, or one that
        cannot be known, is left be."""
        path = os.path.join(self.base, 'service.lock')
        lock = Lock(path)
        until = time.monotonic() + 1.0
        while not lock.acquire():
            old = self._holder()
            if old is None and time.monotonic() < until:
                time.sleep(0.05)
                continue
            if old is None:
                p = _ask(self.sock, {'op': 'ping'})
                if isinstance(p, dict) and isinstance(p.get('version'), str) and _alive(p.get('pid')):
                    old = {'pid': p['pid'], 'version': p['version']}
            break
        else:
            return lock
        if old is None or not newer(self.version, old['version']):
            return None
        _ask(self.sock, {'op': 'stop'})
        for sig, wait_s in ((None, 10.0), (signal.SIGTERM, 5.0), (signal.SIGKILL, 5.0)):
            if sig is not None:
                if self._holder() != old:
                    return None         # another service took the lock meanwhile: left be
                try:
                    os.kill(old['pid'], sig)
                except OSError:
                    pass
            until = time.monotonic() + wait_s
            while time.monotonic() < until:
                if lock.acquire():
                    return lock
                time.sleep(0.1)
        return None

    def _holder(self):
        """The service the lock's file names, {'pid', 'version'}, if its process is running; else None."""
        try:
            with open(os.path.join(self.base, 'service.lock'), encoding='utf-8') as f:
                h = json.load(f)
        except (OSError, ValueError):
            return None
        if isinstance(h, dict) and isinstance(h.get('version'), str) and _alive(h.get('pid')):
            return {'pid': h['pid'], 'version': h['version']}
        return None

    def _write_lock(self, lock, meaning):
        """The lock's file names the service: its process, its version, its Python, whether search by meaning is
        installed in that Python, and when it started."""
        try:
            lock.fh.seek(0)
            lock.fh.truncate()
            lock.fh.write(json.dumps({'pid': os.getpid(), 'version': self.version, 'python': sys.executable,
                                      'meaning': meaning, 'started': time.time()}))
            lock.fh.flush()
        except OSError as e:
            _log('writing the lock\'s file', e)    # a newer version still finds the service by a ping

    def _listen(self):
        """The socket, the user's alone; the file of one a killed service left behind is removed first."""
        try:
            os.unlink(self.sock)
        except FileNotFoundError:
            pass
        srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            srv.bind(self.sock)
            os.chmod(self.sock, 0o600)
            srv.listen(16)
        except OSError:
            srv.close()
            raise
        return srv

    def _client(self, conn):
        """One connection: a request a line, each answered with a line, until the client closes, is silent for CLIENT_S,
        or sends a line longer than MAX_LINE."""
        try:
            conn.settimeout(CLIENT_S)
            with conn, conn.makefile('rb') as lines:
                while True:
                    line = lines.readline(MAX_LINE + 1)
                    if not line or len(line) > MAX_LINE:
                        return
                    if not line.strip():
                        continue
                    with self._lock:
                        self._busy += 1
                    try:
                        try:
                            req = json.loads(line)
                        except ValueError:
                            out = {'error': 'not JSON'}
                        else:
                            out = self.answer(req)
                        conn.sendall((json.dumps(out) + '\n').encode())
                    finally:
                        with self._lock:
                            self._busy -= 1
                            self._answered.notify_all()
        except OSError:
            pass                        # the client went, or was silent too long

    def _poll(self):
        """Each poll: the copies wanted, the live windows' folders and those searched within idle_s, to the indexer,
        with the most threads a window asks for; the copies' indexes and the searches' model unused for UNLOAD_S let
        go; and with no live window and no search for idle_s, a stop."""
        try:
            now = time.time()
            ws = windows(self.base, now)
            with self._lock:
                self._searched = {r: t for r, t in self._searched.items() if now - t < self.idle_s}
                searched = dict(self._searched)
                self._indexes = {r: e for r, e in self._indexes.items() if now - e[1] < UNLOAD_S}
                if not self._busy and hasattr(self.embedder, 'unload'):
                    self.embedder.unload(UNLOAD_S)      # no search is using it: none is between its load and its use
            world = World.make(ws, read_switches(), searched, now, self.idle_s)
            self.world = world
            if world.broken:
                if not self._unread:
                    indexing.log('the search switches could not be read')
                self._unread = True
                self.indexer.set_paused('switches')
            else:
                self._unread = False
                self.indexer.set_paused(None)
                self.indexer.set_roots(world.roots, world.off)
            self.indexer.set_threads(world.threads)
            if ws:
                self._wanted = now
            if now - max([self._wanted] + list(searched.values())) >= self.idle_s:
                self._why = self._why or 'idle'
                self._stopping = True
        except Exception as e:
            _log('a poll', e)

    def _stop(self, lock, srv):
        """A clean stop: no more connections, the indexer stopped (a stop asked for is no death), the requests being
        answered let finish (a stop's own answer among them), the socket's file removed, the stop and why in the log,
        the lock let go."""
        self._stopping = True
        srv.close()
        try:
            self.indexer.stop()
            with self._lock:
                until = time.monotonic() + DRAIN_S
                while self._busy and time.monotonic() < until:
                    self._answered.wait(until - time.monotonic())
        finally:
            try:
                os.unlink(self.sock)
            except OSError:
                pass
            indexing.log('service %s stopped: %s' % (self.version, self._why or 'an error'))
            lock.release()

    # ---- the answers

    def answer(self, req):
        """The answer to one request off the socket (the module's note)."""
        op = req.get('op') if isinstance(req, dict) else None
        if op == 'ping':
            return {'ok': True, 'version': self.version, 'pid': os.getpid()}
        if op == 'stop':
            self._why = self._why or 'asked'
            self._stopping = True       # serve() stops; this answer is sent first, as _stop() waits for it
            return {'ok': True}
        if op == 'totals':              # the index panel's totals (note 206): no roots, no check
            try:
                return self.totals()
            except Exception as e:
                _log('the totals', e)
                return {'error': 'failed'}
        if op not in ('search', 'status', 'check', 'files'):
            return {'error': 'no such op: %r' % (op,)}
        here = req.get('here') if op in ('search', 'status', 'files') else None
        if here is not None and not (isinstance(here, str) and os.path.isabs(here)):
            return {'error': 'here: an absolute folder'}
        if op == 'files':               # the file list with a message (note 206, step 4): no roots, no check
            if here is None:
                return {'error': 'here: an absolute folder'}
            if self.world is None:
                return {'files': [], 'why': 'no world'}
            try:
                return self.files_across(here, str(req.get('query') or ''), req.get('k'))
            except Exception as e:
                _log('a files', e)
                return {'files': [], 'why': 'failed'}
        roots = req.get('roots')
        if here is not None and roots is None and self.world is not None:
            roots = [here]              # a request with `here` answers from the world, and needs no roots
        if not isinstance(roots, list) or not roots or not all(isinstance(r, str) and r for r in roots):
            return {'error': 'roots: a list of folders'}
        try:
            if op == 'check':
                return {'ok': True, 'done': self.check_copies(roots)}
            if op == 'status' and here is not None and self.world is not None:
                return {'text': self.status_across(here)}
            if op == 'status':
                return {'text': self.status(roots)}
            if here is not None and self.world is not None:
                return {'text': self.search_across(here, str(req.get('query') or ''), req.get('k'),
                                                   str(req.get('repo') or '').strip() or None)}
            return {'text': self.search(roots, str(req.get('query') or ''), req.get('k'),
                                        str(req.get('folder') or '').strip() or None)}
        except Exception as e:          # a failed call is an answer, marked so, not a dead service
            _log('a ' + op, e)
            return {'text': f'codebase_search failed: {e}', 'error': True}

    def totals(self):
        """The index panel's totals (note 206), read when it opens and at its refresh: over the copies search keeps up
        to date (the world's roots, which the indexer's progress counts as copies), how many there are and how many are
        indexed: with an index, waiting for nothing (neither queued nor the job, as the progress counts the copies
        waiting) and not set aside; the files, sections and vectors their indexes hold, for this service's model, read
        without an Index (indexer.counts: no vector is loaded); how many are searched by meaning (90% of their sections
        with a vector, the server's rule) of those with sections; how many are set aside; and how many copies are
        switched off. Whether search by meaning is installed beside it. No totals before a poll has made a world."""
        meaning = self.embedder.available()
        w = self.world
        if w is None:
            return {'meaning': meaning, 'totals': None}
        state = self.indexer.progress()
        failed = set(state['failed'])
        busy = {j['root'] for j in state['queue']} | ({state['job']['root']} if state['job'] else set())
        model = getattr(self.embedder, 'model_name', None) or MODEL
        t = dict.fromkeys(('indexed', 'files', 'sections', 'vectors', 'by_meaning', 'with_sections', 'failed'), 0)
        for root in w.roots:
            t['indexed'] += bool(indexed(root)) and root not in busy and root not in failed
            c = counts(root, model=model) or {}
            files, sections, vectors = c.get('files') or 0, c.get('sections') or 0, c.get('vectors') or 0
            t['files'] += files
            t['sections'] += sections
            t['vectors'] += vectors
            t['with_sections'] += bool(sections)
            t['by_meaning'] += bool(sections) and vectors >= 0.9 * sections
            t['failed'] += root in failed
        return {'meaning': meaning, 'totals': {'repositories': dict(t, copies=len(w.roots), off=len(w.off))}}

    def _index(self, root):
        """A copy's Index, kept between searches with its vectors in memory; None while the copy is not indexed
        (indexer.indexed, asked at every use, so a kept Index does not outlast its copy's index being made again). The
        indexer makes it: a search makes nothing."""
        now = time.time()
        built = indexed(root)
        with self._lock:
            e = self._indexes.get(root)
            if not built:
                self._indexes.pop(root, None)
                return None
        if e is None:
            e = [Index(root, cache=cache_dir(root, create=False), embedder=self.embedder), now]
        with self._lock:
            e[1] = now
            self._indexes[root] = e
        return e[0]

    def _check(self, roots):
        """Each copy's check by the indexer, its keyword index brought up to date ahead of the queue, all at once: a
        search waits 2 seconds at most, however many copies it covers. One not done by then, or not made (paused for
        the disk), is answered from what its index holds."""
        done = [False] * len(roots)

        def one(i):
            try:
                done[i] = bool(self.indexer.check(roots[i]))
            except Exception as e:
                _log('the check of ' + roots[i], e)
        others = [threading.Thread(target=one, args=(i,), daemon=True) for i in range(1, len(roots))]
        for t in others:
            t.start()
        if roots:
            one(0)
        for t in others:
            t.join()
        return done

    def check_copies(self, roots):
        """Build again's check: each copy that is not off marked searched and checked now, ahead of the queue, all
        waited on together up to 2 seconds. Per root: whether its index was up to date by then; a copy that is off, or
        outside what search covers, is False."""
        paths = [os.path.realpath(r) for r in roots]
        live = []
        for p in paths:
            e = self.world.copies.get(p) if self.world is not None else None
            if (e.on if e is not None else self.world is None) and not Ignore(p).off and p not in live:
                live.append(p)
        now = time.time()
        with self._lock:
            self._searched.update((p, now) for p in live)
        done = dict(zip(live, self._check(live)))
        return [done.get(p, False) for p in paths]

    def search(self, roots, query, k=None, folder=None):
        """codebase_search's answer over the roots a tab names (search_text), each copy searched checked first."""
        return search_text(roots, query, k, folder, self._index, self._ready,
                           'by keywords; search by meaning is still being built' if self.embedder.available() else
                           'by keywords; search by meaning is not installed')

    def search_across(self, here, query, k=None, repo=None):
        """codebase_search's answer for a tab in `here`: its own repository first, then the best of the others, each by
        name (across.search_across), from the last World a poll made."""
        import across
        return across.search_across(here, query, k, repo, self.world, self._index, self._ready,
                                    'by keywords; search by meaning is still being built' if self.embedder.available()
                                    else 'by keywords; search by meaning is not installed')

    def files_across(self, here, query, k=None):
        """The file list with a message for a tab in `here` (across.files_across), from the last World a poll made."""
        import across
        return across.files_across(here, query, k, self.world, self._index)

    def status_across(self, here):
        """codebase_status's answer for a tab in `here`: its own line, then every repository's state
        (across.status_across), from the last World a poll made."""
        import across
        return across.status_across(here, self.world, self._index, self.indexer.progress(),
                                    '' if self.embedder.available() else ' The embedding runtime is not installed.')

    def _ready(self, live):
        """Before a search: the copies it searches marked searched, and checked; the indexer's state, as the checks
        left it."""
        now = time.time()
        with self._lock:
            self._searched.update((r, now) for r in live)
        self._check(live)
        return self.indexer.progress()

    def status(self, roots):
        """codebase_status's answer over the roots a tab names (status_text), with the indexer's state."""
        return status_text(roots, self._index, self.indexer.progress(),
                           '' if self.embedder.available() else ' The embedding runtime is not installed.')


# ---- the answers' texts: the service's, and a tab's server's while the service is starting or not answering
def _waiting(folders, many, state):
    """While a copy's keyword index is first being made: how far the indexer has got with it, and the queue paused, and
    why (`state`, the indexer's progress, read once for the answer)."""
    job, paused = state['job'], PAUSED.get(state['paused'], '')
    for f in folders:
        if job and job['root'] == f.real and job['total']:
            where = f' of {f.name}' if many else ''
            return (f"The index{where} is being built: {job['done']} of {job['total']} "
                    f"{'files' if job['phase'] == 'keywords' else 'sections'}{paused}. Use grep meanwhile.")
    return f'The index is being built{paused}. Use grep meanwhile.'


def search_text(roots, query, k, folder, index, ready, keywords):
    """codebase_search's answer over the roots a tab names: the service's, and a tab's server's from the indexes on
    disk (server.py). Each copy covered, the one `folder` names or all, less those whose .codebaseignore is '*', is
    searched through its Index, `index(real path)`, None while it is not indexed. `ready` is given the real paths of
    the copies to search, before any is, and gives the indexer's state (progress()). `keywords` is how the search went
    when not by meaning. A hit from a section without a vector yet is marked as such, and after the count of files come
    the copies set aside and the queue paused."""
    folders = _folders(roots)
    many = len(folders) > 1
    k = max(1, min(20, int(k))) if k else default_k(len(folders))
    chosen = folders
    if folder:
        want = folder.strip().rstrip('/').lower()
        chosen = [f for f in folders
                  if want in (f.name.lower(), f.root.lower(), os.path.basename(f.root.rstrip(os.sep)).lower())]
        if not chosen:
            return f"No workspace folder is called {folder!r}. The folders: {', '.join(f.name for f in folders)}."
    on = [f for f in chosen if not Ignore(f.root).off]
    if not on:
        return ("Search is off for this workspace: every folder's .codebaseignore is '*'. Use grep." if many
                else "Search is off for this repository: its .codebaseignore is '*'. Use grep.")
    state = ready([f.real for f in on if not f.error])
    found, lacking = [], []
    for f in on:
        ix = None if f.error else index(f.real)
        if ix is None:
            lacking.append(f)
        else:
            found.append((f, ix) + tuple(ix.search(query, k)))
    aside = [f for f in lacking if not f.error and f.real in state['failed']]    # failed, not being built
    if not found:
        waiting = [f for f in lacking if not f.error and f not in aside]
        said = _set_aside(aside, many) if aside else ''
        if waiting:
            return (said + ' ' if said else '') + _waiting(waiting, many, state)
        return said + ' Use grep.' if said else f'The index could not be built: {lacking[0].error}. Use grep.'
    meaning = all(mode == 'meaning' for _, _, mode, _ in found)
    best = [[(f, h) for h in hits if not h.get('unvectored')] for f, _, _, hits in found]
    late = [[(f, h) for h in hits if h.get('unvectored')] for f, _, _, hits in found]
    if meaning:                     # cosine scores compare across folders
        rows = sorted((r for l in best for r in l), key=lambda r: -r[1]['score'])[:k]
    else:                           # BM25 scores do not: by rank, a folder at a time
        rows = [l[i] for i in range(k) for l in best if i < len(l)][:k]
    # then up to two keyword hits from sections still without vectors, which search by meaning cannot see
    rows += [l[i] for i in range(2) for l in late if i < len(l)][:2]
    files = sum(ix.counts()['files'] for _, ix, _, _ in found)
    how = 'by meaning' if meaning else keywords
    where = (f', in {found[0][0].name}' if folder else
             f" in {len(found)} folder{'' if len(found) == 1 else 's'}") if many else ''
    broken = [f.name for f in lacking if f.error]
    broken = f"; no index for {', '.join(broken)}" if broken else ''
    building = ''.join(f'; {f.name} being built' for f in lacking if not f.error and f not in aside)
    set_aside = ''.join(f'; {f.name} {SET_ASIDE}' for f in on if not f.error and f.real in state['failed'])
    went = f"{how} ({files} files indexed{where}{broken}{building}{set_aside}{PAUSED.get(state['paused'], '')})"
    if not rows:                    # how, and over what, it went: said even when nothing matched
        return f'Nothing matched, {went}. Try other words, or grep for a name.'
    lines = [f"{os.path.join(f.root, h['path']) if many else h['path']}:{h['start']}-{h['end']}  {h['name'][:60]}  "
             f"({'by keywords, no vector yet' if h.get('unvectored') else h['score']})" for f, h in rows]
    return f'Files by relevance, {went}:\n' + '\n'.join(lines)


def _place(f, state):
    """A copy's place in the indexer's queue, or that it is set aside; and the queue paused, and why."""
    queue = [j['root'] for j in state['queue']]
    place = (', ' + SET_ASIDE if f.real in state['failed'] else
             f', {ordinal(queue.index(f.real) + 1)} in the queue' if f.real in queue else '')
    return place + PAUSED.get(state['paused'], '')


def _line(f, ix, state):
    """A copy's status: how it is searched and what its index holds, its place in the queue (or that it is set aside),
    and the queue paused."""
    if f.error:
        return f'index failed: {f.error}'
    if ix is None and f.real in state['failed']:
        return SET_ASIDE + PAUSED.get(state['paused'], '')
    if ix is None:
        return 'being built' + _place(f, state)
    ix.ignore = Ignore(ix.root)     # read again: the service keeps an Index between searches, and never updates it
    s = summary(ix)
    mode = ('off (.codebaseignore is *)' if s['off'] else
            'by meaning' if s['meaning'] and s['sections'] and s['vectors'] >= 0.9 * s['sections'] else
            'by keywords')
    return (f"{mode}. {s['files']} files, {s['sections']} sections, {s['vectors']} with vectors"
            f"{_place(f, state)}. Left out by .codebaseignore: {', '.join(s['ignore']) or 'nothing'}")


def status_text(roots, index, state, said):
    """codebase_status's answer over the roots a tab names: the service's, and a tab's server's from the indexes on
    disk (server.py). Each copy's line, from its Index, `index(real path)` (None while it is not indexed), with its
    place in the queue, or that it is set aside, and the queue paused (`state`, the indexer's progress()); `said` comes
    after what is left out."""
    folders = _folders(roots)
    left_out = LEFT_OUT
    under = f' Indexes under {base_dir(create=False)}.'
    if len(folders) == 1:
        f = folders[0]
        if f.error:
            return f'The index could not be built: {f.error}'
        ix = index(f.real)
        if ix is None and f.real in state['failed']:
            return _set_aside([f], False) + ' Use grep.'
        if ix is None:
            return _waiting([f], False, state)
        return f'Search: {_line(f, ix, state)}; also {left_out}{said}{under}'
    return ('Search by folder:\n' + '\n'.join(
        f'- {f.name}: {_line(f, None if f.error else index(f.real), state)}' for f in folders)
        + '\n' + f'{said} Also left out: {left_out}{under}'.strip())


def upgrade(argv):
    """Started on the machine's Python once search by meaning is installed in the private environment (the window says
    where: CODEINDEX_PYTHON, CODEINDEX_MARKER), the service goes on as that environment's Python, before it takes the
    lock: the same process. Once: that Python may be a link to this one, so the two cannot be told apart by path."""
    py, marker = os.environ.get('CODEINDEX_PYTHON'), os.environ.get('CODEINDEX_MARKER')
    if (not py or not marker or os.environ.get('CODEINDEX_UPGRADED')
            or not os.path.isfile(py) or not os.path.isfile(marker)):
        return
    if Embedder().available():
        return
    try:
        os.execve(py, [py, os.path.abspath(__file__)] + list(argv), dict(os.environ, CODEINDEX_UPGRADED='1'))
    except OSError as e:
        _log('the move onto ' + py, e)


def more_files(want=FILES):
    """Where fewer files may be open at once than `want` (256, on macOS, unless its parent raised it), up to `want`, as
    the hard limit allows: a search keeps a vectors file mapped, and open, for each copy it reads, as long as it holds
    that copy's vectors (UNLOAD_S), and a search across repositories reads one a repository (note 206, Made fast on
    2026-12-19). Windows has no such limit."""
    try:
        import resource
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        to = want if hard == resource.RLIM_INFINITY else min(want, hard)
        if soft != resource.RLIM_INFINITY and soft < to:
            resource.setrlimit(resource.RLIMIT_NOFILE, (to, hard))
    except (ImportError, ValueError, OSError):
        pass


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    upgrade(args)
    more_files()
    p = argparse.ArgumentParser(prog='service.py', description='The codebase search service, one per machine.')
    p.add_argument('--version', help="Agentic Works' version (default: the extension's package.json, own_version())")
    p.add_argument('--idle', type=float, default=IDLE_S,
                   help='stop once no window and no search has wanted it for this many seconds (default: %(default)s)')
    a = p.parse_args(args)
    return Service(a.version or own_version(), idle_s=a.idle, poll_s=float(os.environ.get('CODEINDEX_POLL_S') or 5.0),
                   recheck_s=float(os.environ.get('CODEINDEX_REFRESH_S') or 30.0)).serve()


if __name__ == '__main__':
    sys.exit(main())
