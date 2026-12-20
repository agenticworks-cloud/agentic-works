"""What the codebase search service's indexer asks of the machine (design: docs/notes/206-codebase-search-across-repos.md,
Building it): what says a copy changed, how much a copy is used (the queue's order), whether the machine is on battery
or its disk low (indexing waits), and lowering the indexer thread's priority so the work stays out of the way. Then the
service's log (log_to, log), and the indexer itself (Indexer): the one thread that writes every index, a copy at a time.

Standard library only."""
import ctypes
import json
import os
import platform
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time

import indexer
import scope

RESERVE = 2 * 1024 ** 3         # bytes free below which everything pauses
BATCH = 32                      # sections embedded at a time: a search's check waits on one batch at most
UPKEEP_S = 3600                 # while idle, gone copies tidied and older rules' sections screened again this often
UNLOAD_S = 600                  # the indexer's embedding model let go after this long unused
SWEEP = 500                     # vectors unused for 30 days deleted at a time, while idle


_GIT = {}                       # a copy's real path: its git folder, kept while the folder is there
_GIT_LOCK = threading.Lock()


def git_dir(root):
    """The real path of a copy's git folder (a worktree has its own), or None outside a repository. Read from files
    (scope.git_dir), never by running git, and kept per copy while the folder it gave is there: forget() drops it."""
    with _GIT_LOCK:
        d = _GIT.get(root)
    if d is not None and os.path.isdir(d):
        return d
    d = scope.git_dir(root)
    with _GIT_LOCK:
        if d is None:
            _GIT.pop(root, None)
        else:
            _GIT[root] = d
    return d


def forget(root):
    """The git folder kept for a copy dropped."""
    with _GIT_LOCK:
        _GIT.pop(root, None)


def user_paused(base):
    """Whether the user paused indexing, from the footer's index panel or the status bar: a file <base>/paused."""
    return os.path.exists(os.path.join(base, 'paused'))


def stamp(root):
    """(size, mtime_ns) of HEAD, HEAD's log and the index, None for one missing: a checkout, a commit or a staged change
    moves one of them. () outside a repository."""
    d = git_dir(root)
    if d is None:
        return ()
    out = []
    for rel in ('HEAD', os.path.join('logs', 'HEAD'), 'index'):
        try:
            st = os.stat(os.path.join(d, rel))
            out.append((st.st_size, st.st_mtime_ns))
        except OSError:
            out.append(None)
    return tuple(out)


def uses(root, now=None, days=30):
    """How many entries of the copy's HEAD log are stamped within `days`: how much the copy is used."""
    d = git_dir(root)
    if d is None:
        return 0
    since = (time.time() if now is None else now) - days * 86400
    n = 0
    try:
        with open(os.path.join(d, 'logs', 'HEAD'), errors='replace') as f:
            for line in f:
                try:
                    if int(line.split('\t', 1)[0].split()[-2]) >= since:
                        n += 1
                except (ValueError, IndexError):
                    pass            # a line that is not an entry
    except OSError:
        return 0
    return n


def order(roots, now=None):
    """The copies, the most used first; ties, and copies with none, by path."""
    return sorted(roots, key=lambda r: (-uses(r, now), r))


def _read(path):
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        return ''


def on_battery(power='/sys/class/power_supply'):
    """Whether the machine runs on its own battery. On Linux a supply of type Battery that is discharging, unless its
    scope is Device (a keyboard's or mouse's own cell; none says scope means the system's). On macOS, what pmset says."""
    if sys.platform.startswith('linux'):
        try:
            names = os.listdir(power)
        except OSError:
            return False
        for n in names:
            p = os.path.join(power, n)
            if (_read(os.path.join(p, 'type')) == 'Battery' and _read(os.path.join(p, 'scope')) != 'Device'
                    and _read(os.path.join(p, 'status')) == 'Discharging'):
                return True
        return False
    if sys.platform == 'darwin':
        try:
            r = subprocess.run(['pmset', '-g', 'batt'], capture_output=True, text=True, timeout=10)
        except (OSError, subprocess.SubprocessError):
            return False
        return 'Battery Power' in r.stdout
    return False


def disk_low(path, reserve=RESERVE):
    """Whether the disk holding `path` has less than `reserve` bytes free."""
    try:
        return shutil.disk_usage(path).free < reserve
    except OSError:
        return False


def lower_priority():
    """The calling thread's CPU and I/O priority to the lowest (a thread, not the process: the service answers searches
    in the same one). Failures are ignored: it is a courtesy."""
    try:
        if sys.platform.startswith('linux'):
            tid = threading.get_native_id()
            try:
                os.setpriority(os.PRIO_PROCESS, tid, 19)
            except OSError:
                pass
            nr = {'x86_64': 251, 'aarch64': 30}.get(platform.machine())
            if nr is not None:
                # ioprio_set(IOPRIO_WHO_PROCESS, tid, the idle class)
                ctypes.CDLL(None, use_errno=True).syscall(nr, 1, tid, 3 << 13)
        elif sys.platform == 'darwin':
            # setpriority(PRIO_DARWIN_THREAD, this thread, PRIO_DARWIN_BG)
            ctypes.CDLL(None, use_errno=True).setpriority(3, 0, 0x1000)
    except Exception:
        pass


def _write_json(path, obj):
    """A JSON file written whole, through a temporary file beside it: a reader never sees half of one. False when it
    could not be written (a full disk, say): the indexer goes on."""
    try:
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix='.' + os.path.basename(path) + '.')
    except OSError:
        return False
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(obj, f)
        os.replace(tmp, path)
        return True
    except OSError:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        return False


LOG_MAX = 1 << 20               # bytes: the service's log, past this, is moved to service.log.1 and begun again
_log_lock = threading.Lock()
_log_path = None                # the file this process's stderr goes to, once the service holds its lock (log_to)


def _begin_log(path):
    """stderr appended to the log at `path`, the user's alone, moved to <path>.1 first when past LOG_MAX (an older
    one replaced). False when it cannot be opened: stderr stays as it was."""
    try:
        if os.path.getsize(path) >= LOG_MAX:
            os.replace(path, path + '.1')
    except OSError:
        pass                        # none yet
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    except OSError:
        return False
    try:
        os.fchmod(fd, 0o600)
        sys.stderr.flush()
        os.dup2(fd, 2)
    except (OSError, ValueError, AttributeError):
        return False
    finally:
        os.close(fd)
    return True


def log_to(path):
    """This process's stderr, from now on, the service's log at `path` (the service, once it holds its lock: a start
    that gives way writes nothing there). Past LOG_MAX, at start or at a later line, it is moved aside (_begin_log)."""
    global _log_path
    with _log_lock:
        _log_path = path if _begin_log(path) else None


def log(line):
    """A line in the service's log (stderr), after the time. What it says is the service's own: never a section's text
    or a query."""
    with _log_lock:
        if _log_path is not None:
            try:
                if os.fstat(2).st_size >= LOG_MAX:
                    _begin_log(_log_path)
            except OSError:
                pass
        try:
            print(time.strftime('%Y-%m-%d %H:%M:%S ') + line, file=sys.stderr, flush=True)
        except (OSError, ValueError):
            pass                    # a full disk, say: the line is lost, and nothing else


def _log(what, e):
    """What failed, in the service's log, the indexer's and the service's alike: the exception's type and message, on
    one line, the message cut at 300 characters. Never its repr, which for a file that is not text holds the file's
    bytes. The indexer goes on."""
    try:
        said = ' '.join(str(e).split())[:300]
    except Exception:
        said = ''
    log('%s failed: %s%s' % (what, type(e).__name__, ': ' + said if said else ''))


def _unscreened(folder):
    """Whether a keyword index holds a section screened under older credential rules. One that cannot be read holds
    none, as finish_rescreen() counts it."""
    try:
        db = indexer._read_only(os.path.join(folder, 'keywords.db'))
        try:
            return bool(db.execute('SELECT 1 FROM sections WHERE screened < ? LIMIT 1', (indexer.RULES,)).fetchone())
        finally:
            db.close()
    except sqlite3.Error:
        return False


def _rank(job):
    """Which job runs first: a search's keyword checks, then the vectors that follow them, then the queue's keywords,
    then its vectors; within each, the order they were queued in."""
    return (not job['urgent'], job['phase'] != 'keywords')


class Indexer:
    """The thread that builds and updates every index, a copy at a time, at the lowest CPU and I/O priority (note 206,
    Building it). Its queue: keywords for every copy, the most used first, then meaning (vectors) for each copy its
    keywords left with sections that have none. A search's check of its copy goes ahead of the queue, and the running
    job yields to it at its next file or batch. On battery, or paused by the user, only those
    checks run; under the disk's reserve, or with the search switches unreadable, nothing does.

    Each job is named in <base>/state.json while it runs: a copy whose job was running when the service died, twice in
    a row, is set aside until a new version. What the thread is doing is in progress(), and in <base>/progress.json.
    start() and stop() run the thread; every method may be called from any thread."""

    def __init__(self, base, version, embedder=None, threads=1, poll_s=5.0, recheck_s=30.0, reserve=RESERVE,
                 power='/sys/class/power_supply', on_job=None):
        self.base, self.version, self.on_job = base, version, on_job
        self.poll_s, self.recheck_s, self.reserve, self.power = poll_s, recheck_s, reserve, power
        self._given, self._default, self._threads = embedder, None, threads
        self._lock = threading.Lock()
        self._wake = threading.Condition(self._lock)     # a job queued or ended, the pause changed, new roots, a stop
        self._halt = threading.Event()
        self._halt.set()                                  # set while the thread is not running
        self._thread = None
        self._want = None                                 # the roots set_roots() named, until the thread takes them in
        self._roots = set()
        self._queue = []                                  # jobs: {'root', 'phase', 'urgent', 'after'}
        self._job = self._ix = None                       # the job running, and its copy's Index
        self._want_off = set()                            # copies switched off, until the thread takes them in
        self._drop = set()                                # copies whose index is to be deleted, until it is
        self._switches = False                            # the service's pause: the search switches cannot be read
        self._paused = None
        self._current, self._crashes, self._failed = None, {}, set()     # what state.json says
        self._stamps = {}                                 # a copy in scope: its stamp when last looked at
        self._checked = {}                                # a copy: (start, stamp) of its last keywords job to finish
        self._ended = {}                                  # a copy: the start of its last keywords job to end, however
        self._next_poll = self._upkeep_at = 0.0
        self._published, self._published_at = None, 0.0
        # armed by the upkeep once every copy on disk has marked its vectors, until a sweep deletes fewer than SWEEP:
        # after a month without the service, every vector is old, and a sweep before the marks would take them all
        self._sweeping = False

    # ---- from any thread

    def start(self):
        """The thread started, once state.json is read; nothing while one is alive, running or still stopping (a stop
        that timed out: it ends at its job's next file or batch). Never two threads."""
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return
            os.makedirs(self.base, mode=0o700, exist_ok=True)
            self._load_state()
            self._halt = threading.Event()
            self._thread = threading.Thread(target=self._run, args=(self._halt,), name='indexer', daemon=True)
            self._thread.start()

    def stop(self, wait_s=10.0):
        """A stop asked for, which is not a death: state.json's current is cleared at once, before the running job
        yields at its next file or batch (a process ended meanwhile, as a newer version's takeover ends one 15 seconds
        on, counts no death), and the thread is joined, waiting up to wait_s; once halted it starts no job (_work), so
        current stays cleared. A thread that has not ended by then is kept, so that start() starts no second one beside
        it."""
        with self._lock:
            thread = self._thread
            self._halt.set()
            self._wake.notify_all()
            if self._current is not None:
                self._current = None
                self._save_state()
        if thread is None:
            return
        thread.join(wait_s)
        with self._lock:
            if self._thread is thread and not thread.is_alive():
                self._thread = None

    def set_roots(self, roots, off=()):
        """The copies to keep up to date, kept as real paths, taken in by the thread at once: a new one is queued for
        keywords, the most used first; one that leaves is no longer looked at, its queued jobs are dropped (a search's
        stay), and its running job yields. `off`, the copies switched off: each has all its queued jobs dropped (a
        search's too), its running job yields, and its keyword index deleted (indexer.remove_index), as has one that
        left the scope and whose folder is gone; one still there is kept. A deletion that found its lock held is tried
        again at each poll. With the switches unreadable (set_paused) nothing is deleted."""
        want = {os.path.realpath(r) for r in roots}
        off = {os.path.realpath(r) for r in off}
        want -= off
        with self._lock:
            if want != (self._roots if self._want is None else self._want) or off:
                self._want = want
                self._want_off |= off
                self._wake.notify_all()

    def set_paused(self, reason):
        """The service's own pause: 'switches' when the search switches cannot be read, else None."""
        with self._lock:
            if (reason == 'switches') != self._switches:
                self._switches = reason == 'switches'
                self._next_poll = 0.0
                self._wake.notify_all()

    def set_threads(self, n):
        """The threads the default embedder may use: at another number it is let go, to be made again with them. A
        meaning job running on it yields at its next batch, and goes on, at the front of the queue, on the new one."""
        with self._lock:
            if n != self._threads:
                self._threads, self._default = n, None

    def check(self, root, wait_s=2.0):
        """A search's check of its copy: whether its keyword index is up to date with it. True at once for a copy
        checked within recheck_s whose stamp is unchanged; False at once while paused for the disk or the switches, for a copy switched off or set
        aside, or with the thread stopped. Else a keywords job ahead of everything (the running job yields at its next
        file or batch), waited on up to wait_s: False when it has not finished by then, though it still runs."""
        root = os.path.realpath(root)
        with self._lock:
            if self._halt.is_set() or root in self._failed or root in self._drop or root in self._want_off:
                return False
            if self._paused in ('disk', 'switches'):     # whether the copy is off is not known: no answer
                return False
            last = self._checked.get(root)
        if last and time.monotonic() - last[0] < self.recheck_s and stamp(root) == last[1]:
            return True
        asked = time.monotonic()
        with self._lock:
            if self._paused in ('disk', 'switches'):
                return False
            self._enqueue(root, 'keywords', urgent=True)
            self._wake.notify_all()
            while self._ended.get(root, 0.0) < asked:
                left = asked + wait_s - time.monotonic()
                if left <= 0 or self._halt.is_set() or self._paused in ('disk', 'switches'):
                    return False
                self._wake.wait(left)
            return self._checked.get(root, (0.0,))[0] >= asked

    def failed(self, root):
        """Whether a copy is set aside."""
        root = os.path.realpath(root)
        with self._lock:
            return root in self._failed

    def progress(self):
        """What the thread is doing: whether it is paused and why, the job running and how far it has got, the queue
        in the order it runs in, and the copies set aside."""
        with self._lock:
            job, p = self._job, (self._ix.progress if self._ix is not None else {})
            return {'at': time.time(), 'version': self.version, 'pid': os.getpid(), 'paused': self._paused,
                    'copies': len(self._roots),
                    'waiting': len({j['root'] for j in self._queue} | ({job['root']} if job else set())),
                    'job': None if job is None else {'root': job['root'], 'phase': job['phase'],
                                                     'done': p.get('done', 0), 'total': p.get('total', 0),
                                                     'urgent': job['urgent']},
                    'queue': [{'root': j['root'], 'phase': j['phase']} for j in sorted(self._queue, key=_rank)],
                    'failed': sorted(self._failed)}

    # ---- under the lock

    def _load_state(self):
        """At start: a job state.json names, left running when the service died, adds one to its copy's count, and a
        copy at two is set aside. A state.json of another version, or one that cannot be read, starts afresh."""
        self._current, self._crashes, self._failed = None, {}, set()
        try:
            with open(os.path.join(self.base, 'state.json')) as f:
                old = json.load(f)
            if old.get('version') == self.version:
                self._crashes = {str(r): int(n) for r, n in (old.get('crashes') or {}).items()}
                self._failed = {str(r) for r in old.get('failed') or []}
                left = (old.get('current') or {}).get('root')
                if isinstance(left, str) and left:
                    self._crashes[left] = self._crashes.get(left, 0) + 1
                    if self._crashes[left] >= 2:
                        self._failed.add(left)
        except (OSError, ValueError, TypeError, AttributeError):
            self._crashes, self._failed = {}, set()
        self._save_state()

    def _save_state(self):
        _write_json(os.path.join(self.base, 'state.json'), {'version': self.version, 'current': self._current,
                                                           'crashes': self._crashes, 'failed': sorted(self._failed)})

    def _enqueue(self, root, phase, urgent=False, front=False, after=0.0):
        """A job queued: a search's (urgent) for any copy, the queue's for a copy in scope, none for a copy set aside.
        A copy is never queued twice for one phase: one queued already turns urgent, behind the other urgent jobs, or
        with `front` goes to the front."""
        if root in self._failed or root in self._drop or not (urgent or root in self._roots):
            return
        for j in self._queue:
            if j['root'] == root and j['phase'] == phase:
                if urgent and not j['urgent']:
                    j['urgent'], j['after'] = True, 0.0
                    self._queue.remove(j)
                    self._queue.append(j)
                elif front:
                    self._queue.remove(j)
                    self._queue.insert(0, j)
                return
        j = {'root': root, 'phase': phase, 'urgent': urgent, 'after': after}
        if front:
            self._queue.insert(0, j)
        else:
            self._queue.append(j)

    def _check_queued(self):
        """Whether a search's keyword check is waiting."""
        return any(j['urgent'] and j['phase'] == 'keywords' for j in self._queue)

    def _pick(self, now):
        """Where in the queue the job to run next is, or None. Under the disk's reserve none; on battery only a search's
        keyword check; the same when paused by the user; none with the search switches unreadable; a job another process
        held back waits for its time."""
        if self._paused in ('disk', 'switches'):
            return None
        best = None
        for i, j in enumerate(self._queue):
            if j['after'] > now or (self._paused in ('battery', 'user') and not (j['urgent'] and j['phase'] == 'keywords')):
                continue
            if best is None or _rank(j) < _rank(self._queue[best]):
                best = i
        return best

    # ---- on the thread

    def _run(self, halt):
        lower_priority()
        while not halt.is_set():
            try:
                if self._want is not None or time.monotonic() >= self._next_poll:
                    self._poll()
                with self._lock:
                    i = self._pick(time.monotonic())
                    job = self._queue.pop(i) if i is not None else None
                    idle = job is None and not self._queue and self._paused is None
                if job is not None:
                    outcome = self._work(job, halt)
                    # one that yielded goes back to the front of its queue; one another process held back, to the back
                    with self._lock:
                        if outcome == 'yielded':
                            self._enqueue(job['root'], job['phase'], job['urgent'], front=True)
                        elif outcome == 'busy':
                            self._enqueue(job['root'], job['phase'], after=time.monotonic() + self.poll_s)
                elif idle and time.monotonic() >= self._upkeep_at:
                    self._upkeep_at = time.monotonic() + UPKEEP_S
                    if not self._upkeep(halt):
                        self._upkeep_at = 0.0     # a job came first: again when next idle
                else:
                    self._publish(now=True)
                    with self._lock:
                        if not halt.is_set() and self._want is None and self._pick(time.monotonic()) is None:
                            self._wake.wait(max(0.0, self._next_poll - time.monotonic()))
            except Exception as e:
                _log('a round of the queue', e)
                halt.wait(self.poll_s)
        self._publish(now=True)

    def _poll(self):
        """Each poll: the copies set_roots() named taken in; the battery and the disk; each copy's stamp, a changed one
        queued for keywords; the embedder let go after 10 minutes unused; and while idle, once the upkeep has armed it,
        vectors unused for 30 days deleted, SWEEP at a time, until fewer are left. The next is due poll_s after this one
        ends: on a busy machine, where this thread's git calls wait their turn, a job still gets on between polls."""
        try:
            with self._lock:
                want, self._want = self._want, None
                off, self._want_off = self._want_off, set()
                failed, switches = set(self._failed), self._switches
            roots = self._roots if want is None else want
            new = order(want - self._roots) if want is not None else []
            paused = ('disk' if disk_low(self.base, self.reserve) else 'switches' if switches
                      else 'user' if user_paused(self.base) else 'battery' if on_battery(self.power) else None)
            stamps = {r: stamp(r) for r in roots if r not in failed}
            with self._lock:
                if want is not None:
                    left = self._roots - want
                    self._roots = want
                    self._drop |= off | {r for r in left if not os.path.isdir(r)}
                    self._drop -= want
                    self._queue = [j for j in self._queue
                                   if j['root'] in want or (j['urgent'] and j['root'] not in self._drop)]
                    self._stamps = {r: s for r, s in self._stamps.items() if r in want}
                    for r in new:
                        self._enqueue(r, 'keywords')
                if paused != self._paused:
                    self._paused = paused
                    self._wake.notify_all()
                for r, s in stamps.items():
                    if self._stamps.get(r) != s:
                        self._stamps[r] = s
                        self._enqueue(r, 'keywords')
                idle = self._job is None and not self._queue and paused is None
                dropping = [] if paused == 'switches' else [
                    r for r in sorted(self._drop) if self._job is None or self._job['root'] != r]
                e = self._given if self._given is not None else self._default
            for r in dropping:            # a lock held by another process: kept, tried again at the next poll
                try:
                    done = indexer.remove_index(r, wait_s=0)
                except Exception as err:
                    done = False
                    _log('the deletion of the index of ' + r, err)
                if done:
                    forget(r)
                    with self._lock:
                        self._drop.discard(r)
                        self._checked.pop(r, None)
                        self._ended.pop(r, None)
            if hasattr(e, 'unload'):
                e.unload(UNLOAD_S)
            if idle and self._sweeping:
                try:
                    self._sweeping = indexer.sweep(limit=SWEEP) >= SWEEP
                except Exception as e:
                    self._sweeping = False        # again after the next upkeep
                    _log('the sweep of old vectors', e)
        finally:
            self._next_poll = time.monotonic() + self.poll_s

    def _should_yield(self, job, halt):
        """Asked by the running job before each file or batch, when the thread also polls, if one is due, and writes
        progress.json, at most once a second. Yes when stopping or under the disk's reserve; for a meaning job whose
        default embedder set_threads() let go; for any job but a search's keyword check, on battery or when such a
        check is queued; for the upkeep's, when anything is queued; for the queue's, when its copy has left the scope.
        Not for a keywords job of the queue's: only a search's check goes ahead of the queue."""
        if self._want is not None or time.monotonic() >= self._next_poll:
            self._poll()
        self._publish()
        with self._lock:
            if halt.is_set() or self._paused in ('disk', 'switches') or job['root'] in self._drop:
                return True
            if job['phase'] == 'meaning' and self._given is None and self._ix.embedder is not self._default:
                return True
            if job['urgent'] and job['phase'] == 'keywords':
                return False
            if self._paused in ('battery', 'user') or self._check_queued():
                return True
            if job.get('upkeep'):
                return bool(self._queue)
            return not job['urgent'] and job['root'] not in self._roots

    def _work(self, job, halt):
        """One job: 'done', 'yielded', 'busy' (another process holds the copy's lock: server.py --index), 'gone' (so
        is its folder) or 'failed'. A keywords job brings the copy's keyword index up to date, and queues its vectors
        when sections are left without; a meaning job makes them, BATCH at a time, and marks them used.

        state.json names the job while it runs. The copy's count of deaths is dropped once the copy is through: its
        meaning job done, or its keywords job done with no meaning job left queued. Not at every job's end: each start
        runs a copy's keywords first, which would clear the count of a copy whose vectors kill the service each
        time."""
        root, phase = job['root'], job['phase']
        begun, was, outcome, through = time.monotonic(), None, 'gone', False
        if os.path.isdir(root):
            was = stamp(root) if phase == 'keywords' else None
            with self._lock:
                if halt.is_set():                     # stopping: no job starts, and current, once cleared, stays so
                    return 'yielded'
                if was is not None and root in self._roots:
                    self._stamps[root] = was
                self._current, self._job = {'root': root, 'phase': phase}, job
                self._save_state()
            self._publish()
            outcome, said = 'failed', []

            def should_yield():
                if self._should_yield(job, halt):
                    said.append(True)
                    return True
                return False
            try:
                if self.on_job and not job.get('upkeep'):
                    self.on_job(phase, root, job['urgent'])
                ix = indexer.Index(root, embedder=self._embedder())
                with self._lock:
                    self._ix = ix
                got = (ix.update(should_yield=should_yield) if phase == 'keywords' else
                       ix.embed_missing(batch=BATCH, should_yield=should_yield))
                outcome = 'busy' if got is None else 'yielded' if said else 'done'
                if outcome == 'done' and phase == 'meaning':
                    through = True
                    ix.touch()
                elif outcome == 'done':
                    c = ix.counts() if ix.embedder is not None and ix.embedder.available() else None
                    short = c['sections'] - c['vectors'] if c else 0
                    with self._lock:
                        if short:        # after a search's check, ahead of the queue when at most one in ten is short
                            self._enqueue(root, 'meaning', job['urgent'] and short * 10 <= c['sections']
                                          and self._paused != 'battery')
                        through = not any(j['root'] == root and j['phase'] == 'meaning' for j in self._queue)
            except Exception as e:
                _log('%s of %s' % (phase, root), e)
            finally:
                with self._lock:
                    self._current = self._job = self._ix = None
                    if through:
                        self._crashes.pop(root, None)
                    self._save_state()
        with self._lock:
            if phase == 'keywords' and outcome != 'yielded':
                self._ended[root] = begun
                if outcome == 'done':
                    self._checked[root] = (begun, was)
            self._wake.notify_all()
        return outcome

    def _upkeep(self, halt):
        """Once an hour while idle. The keyword indexes of gone copies, and older versions' files, deleted (tidy).
        Every copy with a keyword index on disk, in scope or not, set aside or not, marks its vectors used, once a day
        (touch(); a meaning job does it too, but a copy whose vectors are all made gets none); only then is the sweep
        armed, so that it never takes a vector a copy still has. A copy whose mark fails is logged and passed over, and
        the sweep is not armed that round. Each index holding sections screened under older credential rules updated,
        its copy being there and not set aside; then the vectors no section has confirmed under the current rules
        deleted (finish_rescreen). Before each step and each copy it gives way to a stop or a search's check, returning
        False: it runs again when next idle."""
        try:
            if self._gives_way(halt):
                return False
            indexer.tidy()
            on_disk = [(folder, root) for folder, root in indexer.indexes() if root and os.path.isdir(root)]
            e, marked = self._embedder(), True
            for folder, root in on_disk:
                if self._gives_way(halt):
                    return False
                try:
                    indexer.Index(root, cache=folder, embedder=e).touch()
                except Exception as err:      # one index that cannot be marked: the others are, the upkeep goes on
                    marked = False
                    _log('the daily mark of ' + root, err)
            if marked:
                self._sweeping = True
            with self._lock:
                failed = set(self._failed)
            for folder, root in on_disk:
                if self._gives_way(halt):
                    return False
                if root not in failed and _unscreened(folder):
                    job = {'root': root, 'phase': 'keywords', 'urgent': False, 'after': 0.0, 'upkeep': True}
                    if self._work(job, halt) == 'yielded':
                        return False
            if self._gives_way(halt):
                return False
            indexer.finish_rescreen()
        except Exception as e:
            _log('the hourly upkeep', e)
        return True

    def _gives_way(self, halt):
        """Whether the upkeep stops where it is: a stop asked for, or a search's check waiting."""
        with self._lock:
            return halt.is_set() or self._check_queued()

    def _embedder(self):
        """The jobs' embedder: the one given, else indexer.Embedder(threads=n), made on this thread, where its model
        is first used: onnxruntime's threads take this thread's priority."""
        with self._lock:
            if self._given is not None:
                return self._given
            if self._default is None:
                self._default = indexer.Embedder(threads=self._threads)
            return self._default

    def _publish(self, now=False):
        """progress.json, when what it says has changed: while jobs run, at most once a second; with `now` (the thread
        idle, or stopping), at once."""
        if not now and time.monotonic() - self._published_at < 1.0:
            return
        p = self.progress()
        same = dict(p, at=None)
        if same != self._published and _write_json(os.path.join(self.base, 'progress.json'), p):
            self._published, self._published_at = same, time.monotonic()
