"""Codebase search service (codeindex/): the machine's checks, and what is built on them. No model is loaded."""
import contextlib
import importlib.util
import io
import json
import os
import re
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'codeindex'))
sys.path.insert(0, HERE)
import indexer  # noqa: E402
import indexing  # noqa: E402
import service  # noqa: E402
import across  # noqa: E402
import scope  # noqa: E402
from codeindex_util import Fake, call, commit, git, many, repo, wait_for, write  # noqa: E402

TMP = tempfile.mkdtemp(prefix='perch-codeservice-')
os.environ['CODEINDEX_CACHE'] = os.path.join(TMP, 'cache')       # never the developer's own ~/.cache
os.environ['CODEINDEX_MODELS'] = os.path.join(TMP, 'models')
started = []                    # the services (a cache each) and tabs' servers the tests start: the finally stops them
indexers = []                   # the service's in-process indexers, stopped there too: none goes on writing into TMP
STDERR = os.dup(2)              # a service run in this process turns stderr into a log in TMP: kept, to say what failed


def stop_service(cache):
    """The service in this cache, whoever started it (a tab's server starts its own, in a session of its own), asked to
    stop: True once it lets go of its lock within 10 seconds; else ended, by the pid its lock's file names, and False.
    Never raises: the finally calls it too."""
    try:
        call(os.path.join(cache, 'service.sock'), {'op': 'stop'}, timeout=2.0)
        path = os.path.join(cache, 'service.lock')
        lock = indexer.Lock(path)
        if not os.path.exists(path) or wait_for(lock.acquire, 10):
            lock.release()
            return True
        with open(path) as f:
            os.kill(json.load(f)['pid'], signal.SIGKILL)
    except Exception:
        pass
    return False


try:
    # ---- a copy's git folder, and what says it changed
    a = repo(TMP, 'a')
    git(a, 'worktree', 'add', '-q', os.path.join(TMP, 'a-wt'))
    assert indexing.git_dir(os.path.join(TMP, 'a-wt')) == os.path.realpath(os.path.join(a, '.git', 'worktrees', 'a-wt'))
    assert indexing.git_dir(TMP) is None and indexing.stamp(TMP) == ()
    s0 = indexing.stamp(a)
    git(a, 'checkout', '-q', '-b', 'other')
    s1 = indexing.stamp(a)
    write(a, 'later.md', '# Later\n\nlater\n')
    commit(a)
    assert s0 != s1 != indexing.stamp(a), 'a checkout; a commit, which moves the branch and adds to HEAD\'s log'

    # ---- the most used first, by HEAD's log over 30 days
    NOW = time.time()

    def reflog(root, *days):
        with open(os.path.join(indexing.git_dir(root), 'logs', 'HEAD'), 'w') as f:
            for d in days:
                f.write('%s %s t <t@t> %d +0000\tcommit: x\n' % ('0' * 40, '1' * 40, NOW - d * 86400))
    reflog(a, 1, 2, 40)
    assert indexing.uses(a, NOW) == 2
    b, c = repo(TMP, 'b'), repo(TMP, 'c')
    reflog(a, 1)
    reflog(b, 40)
    reflog(c, 1, 2, 3)
    assert indexing.order([b, TMP, a, c], NOW) == [c, a, TMP, b]

    # ---- on battery: the machine's battery, not a keyboard's
    def supply(power, name, **files):
        for k, v in files.items():
            write(power, name + '/' + k, v + '\n')
    if sys.platform.startswith('linux'):
        kb = os.path.join(TMP, 'power-kb')
        supply(kb, 'hidpp_battery_0', type='Battery', scope='Device', status='Discharging')
        lap = os.path.join(TMP, 'power-laptop')
        supply(lap, 'BAT0', type='Battery', status='Discharging')
        supply(lap, 'AC', type='Mains', online='0')
        plugged = os.path.join(TMP, 'power-plugged')
        supply(plugged, 'BAT0', type='Battery', status='Charging')
        supply(plugged, 'AC', type='Mains', online='1')
        assert [indexing.on_battery(p) for p in (kb, lap, plugged, os.path.join(TMP, 'none'))] == [False, True, False, False]

    # ---- the disk, and the indexer's thread at the lowest priority
    assert indexing.disk_low(TMP, reserve=1 << 60) and not indexing.disk_low(TMP, reserve=0)
    if sys.platform.startswith('linux'):
        seen, before = {}, os.getpriority(os.PRIO_PROCESS, threading.get_native_id())

        def low():
            indexing.lower_priority()
            tid = threading.get_native_id()
            seen['nice'] = os.getpriority(os.PRIO_PROCESS, tid)
            seen['io'] = subprocess.run(['ionice', '-p', str(tid)], capture_output=True, text=True).stdout if shutil.which('ionice') else 'idle'
        th = threading.Thread(target=low)
        th.start()
        th.join()
        assert seen['nice'] == 19 and 'idle' in seen['io'], seen
        assert os.getpriority(os.PRIO_PROCESS, threading.get_native_id()) == before, 'the caller\'s thread is left be'

    # From here the indexers' threads run at normal priority: at the lowest, other programs that keep every core busy
    # (test files run beside this one) leave them no turn within the limits below
    lowered = []
    indexing.lower_priority = lambda: lowered.append(threading.current_thread().name)

    # ---- the indexer: a copy at a time, keywords for every copy first, then meaning, the most used first
    BASE, jobs = os.environ['CODEINDEX_CACHE'], []

    def note(phase, root, urgent):
        jobs.append((phase, os.path.basename(root), urgent))
    qa, qb, qc = many(TMP, 'qa'), many(TMP, 'qb'), many(TMP, 'qc')
    reflog(qa, 1)
    reflog(qb, 40)
    reflog(qc, 1, 2, 3)
    ixr = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1, on_job=note)
    ixr.set_roots([qa, qb, qc])
    ixr.start()
    assert wait_for(lambda: len(jobs) >= 6)
    assert lowered == ['indexer'], 'the indexer\'s own thread asks for the lowest priority, once'
    assert jobs[:6] == [('keywords', 'qc', False), ('keywords', 'qa', False), ('keywords', 'qb', False),
                        ('meaning', 'qc', False), ('meaning', 'qa', False), ('meaning', 'qb', False)], jobs
    assert set(ixr.progress()) == {'at', 'version', 'pid', 'paused', 'job', 'queue', 'failed', 'copies', 'waiting'}
    assert json.load(open(os.path.join(BASE, 'progress.json')))['version'] == '1.0.0'
    assert wait_for(lambda: ixr.progress()['job'] is None and not ixr.progress()['queue'])
    del jobs[:]
    t = time.time()
    assert ixr.check(qb) and time.time() - t < 0.1 and jobs == [], 'checked lately and unchanged: no job'
    write(qa, 'later.md', '# Later\n\nwritten later\n')
    commit(qa)
    assert wait_for(lambda: ('keywords', 'qa', False) in jobs, 3), 'a commit: keywords again'
    ixr.stop()
    assert json.load(open(os.path.join(BASE, 'state.json')))['current'] is None

    # ---- git folders kept (a look at a copy runs no git), copies switched off or gone dropped, the user's pause
    a, b, c = (os.path.realpath(repo(TMP, n)) for n in ('ka', 'kb', 'kc'))
    ibase = os.path.join(TMP, 'ixbase')
    calls, real_run = [], subprocess.run
    subprocess.run = lambda *x, **k: calls.append(x) or real_run(*x, **k)
    try:
        indexing.forget(a)
        indexing.stamp(a)
        indexing.stamp(a)
        indexing.uses(a)
        assert calls == [], 'a look at a copy runs no git'
    finally:
        subprocess.run = real_run
    ix = indexing.Indexer(ibase, 'v', embedder=Fake(), poll_s=0.05)
    try:
        ix.set_roots([a, b])
        ix.start()
        assert wait_for(lambda: indexer.indexed(a) and indexer.indexed(b))
        assert ix.progress()['copies'] == 2 and wait_for(lambda: ix.progress()['waiting'] == 0)
        kw = lambda r: os.path.join(indexer.cache_dir(r, create=False), 'keywords.db')
        ix.set_roots([a, b], off=[b])
        assert wait_for(lambda: not os.path.exists(kw(b))) and os.path.exists(kw(a))
        gone = os.path.realpath(repo(TMP, 'gone'))
        ix.set_roots([a, gone])
        assert wait_for(lambda: indexer.indexed(gone))
        shutil.rmtree(gone)
        ix.set_roots([a])
        assert wait_for(lambda: not os.path.exists(kw(gone)))
        held = indexer.Lock(os.path.join(indexer.cache_dir(a, create=False), 'update.lock'))
        assert held.acquire()
        ix.set_roots([], off=[a])
        time.sleep(0.3)
        other = os.path.realpath(repo(TMP, 'kother'))
        t = time.time()
        assert ix.check(other) and time.time() - t < 1.0, 'the poll does not wait on a held lock'
        assert os.path.exists(kw(a)), 'its lock held: kept, tried again'
        held.release()
        assert wait_for(lambda: not os.path.exists(kw(a)))
        open(os.path.join(ibase, 'paused'), 'w').close()
        assert wait_for(lambda: ix.progress()['paused'] == 'user')
        assert ix.check(c), "a search's check still runs"
        os.unlink(os.path.join(ibase, 'paused'))
        assert wait_for(lambda: ix.progress()['paused'] is None)
        ix.set_paused('switches')
        assert wait_for(lambda: ix.progress()['paused'] == 'switches') and ix.check(c) is False
        ix.set_roots([], off=[c])
        time.sleep(0.5)
        assert os.path.exists(kw(c)), 'the switches unreadable: nothing deleted'
        ix.set_paused(None)
        assert wait_for(lambda: not os.path.exists(kw(c)))
    finally:
        ix.stop()
    assert indexer.remove_index(a) is True, 'nothing there: nothing to hold'

    # ---- a search's check goes ahead of the queue, waiting on one batch at most
    del jobs[:]
    qd, qe = many(TMP, 'qd'), many(TMP, 'qe', 400)
    reflog(qd, 1, 2)
    reflog(qe, 1)
    slow = indexing.Indexer(BASE, '1.0.0', embedder=Fake(delay=0.3), poll_s=0.1, recheck_s=0, on_job=note)
    slow.set_roots([qd, qe])
    slow.start()
    assert wait_for(lambda: ('meaning', 'qe', False) in jobs, 20)
    assert json.load(open(os.path.join(BASE, 'state.json')))['current'] == {'root': os.path.realpath(qe),
                                                                           'phase': 'meaning'}
    write(qd, 'zebra.md', '# Zebra\n\nzebra crossing\n')
    t = time.time()
    assert slow.check(qd) and time.time() - t < 2.0
    assert [h['path'] for h in indexer.Index(qd).keywords('zebra crossing')] == ['zebra.md']
    assert wait_for(lambda: ('meaning', 'qd', True) in jobs, 5), 'one section short: its vector ahead of the queue'
    slow.stop()

    # ---- on battery the queue waits; a search's check still runs, by keywords
    if sys.platform.startswith('linux'):
        del jobs[:]
        qf = many(TMP, 'qf', 5)
        bat = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1, power=lap, on_job=note)
        bat.set_roots([qf])
        bat.start()
        assert wait_for(lambda: bat.progress()['paused'] == 'battery')
        time.sleep(0.5)
        assert jobs == []
        assert bat.check(qf) and jobs == [('keywords', 'qf', True)]
        time.sleep(0.5)
        assert jobs == [('keywords', 'qf', True)], 'no vectors on battery'
        bat.stop()

    # ---- under the disk's reserve, nothing runs
    full = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1, reserve=1 << 60, on_job=note)
    full.set_roots([qa])
    full.start()
    assert wait_for(lambda: full.progress()['paused'] == 'disk')
    t = time.time()
    assert full.check(qa) is False and time.time() - t < 0.5
    full.stop()

    # ---- set aside: a copy whose job was running when the service died, twice in a row, until a new version
    del jobs[:]
    qg = os.path.realpath(many(TMP, 'qg', 3))
    with open(os.path.join(BASE, 'state.json'), 'w') as f:
        json.dump({'version': '1.0.0', 'current': {'root': qg, 'phase': 'keywords'}, 'crashes': {qg: 1},
                   'failed': []}, f)
    st = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1, on_job=note)
    st.set_roots([qg])
    st.start()
    assert wait_for(lambda: st.failed(qg)) and st.progress()['failed'] == [qg]
    time.sleep(0.5)
    assert not any(j[1] == 'qg' for j in jobs)
    st.stop()
    nv = indexing.Indexer(BASE, '1.0.1', embedder=Fake(), poll_s=0.1, on_job=note)
    nv.set_roots([qg])
    nv.start()
    assert not nv.failed(qg) and wait_for(lambda: ('keywords', 'qg', False) in jobs), 'a new version tries it again'
    nv.stop()

    # ---- a copy's count of deaths stays until it is through: past its keywords while it has vectors to make (none
    # without an embedder)
    qh = os.path.realpath(many(TMP, 'qh', 2))
    write(qh, 'own.md', '# Own\n\nowl ledger\n')                     # a section no copy has a vector for
    commit(qh)
    left = {'version': '1.0.1', 'current': {'root': qh, 'phase': 'meaning'}, 'crashes': {}, 'failed': []}
    counted = []

    def crashes():
        with open(os.path.join(BASE, 'state.json')) as f:
            return json.load(f)['crashes']

    class Unavailable(Fake):
        def available(self):
            return False
    for e, want in ((Unavailable(), [('keywords', 1)]), (Fake(), [('keywords', 1), ('meaning', 1)])):
        with open(os.path.join(BASE, 'state.json'), 'w') as f:
            json.dump(left, f)
        del counted[:]
        th = indexing.Indexer(BASE, '1.0.1', embedder=e, poll_s=0.1,
                              on_job=lambda phase, root, urgent: counted.append((phase, crashes().get(qh))))
        th.set_roots([qh])
        th.start()
        assert wait_for(lambda: crashes() == {}) and counted == want, counted
        th.stop()

    # ---- a check not done within wait_s says so, and its job still runs
    del jobs[:]
    qi = many(TMP, 'qi', 2)
    write(qi, 'own.md', '# Own words\n\nquince orchard\n')          # one batch of vectors, half a second long
    commit(qi)
    late = indexing.Indexer(BASE, '1.0.1', embedder=Fake(delay=0.5), poll_s=0.1, recheck_s=0, on_job=note)
    late.set_roots([qi])
    late.start()
    assert wait_for(lambda: ('meaning', 'qi', False) in jobs)
    time.sleep(0.2)
    write(qi, 'walnut.md', '# Walnut\n\nwalnut shell\n')
    t = time.time()
    assert late.check(qi, wait_s=0.1) is False and time.time() - t < 0.4, 'its batch goes on: not done in 0.1 s'
    assert wait_for(lambda: [h['path'] for h in indexer.Index(qi).keywords('walnut shell')] == ['walnut.md'], 3)
    late.stop()

    # ---- a stop asked for is never a death: state.json's current is cleared as the stop is asked, while the job still
    # runs (a newer version's takeover ends the process 15 seconds on, inside a slow join), and once halted the thread
    # starts no other job
    class Held(Fake):
        """A batch of vectors that ends when the test lets it."""
        def __init__(self):
            super().__init__()
            self.inside, self.go = threading.Event(), threading.Event()

        def passages(self, texts):
            self.inside.set()
            self.go.wait(20)
            return super().passages(texts)

    def current():
        with open(os.path.join(BASE, 'state.json')) as f:
            return json.load(f)['current']
    del jobs[:]
    held, ql = Held(), os.path.realpath(many(TMP, 'ql', 2))
    write(ql, 'own.md', '# Held\n\nheron ledger, held\n')          # a section no copy has a vector for
    commit(ql)
    hold = indexing.Indexer(BASE, '1.0.1', embedder=held, poll_s=0.1, on_job=note)
    hold.set_roots([ql])
    hold.start()
    stopping = threading.Thread(target=hold.stop)
    try:
        assert held.inside.wait(10) and current() == {'root': ql, 'phase': 'meaning'}, current()
        stopping.start()
        assert wait_for(lambda: current() is None, 2), 'cleared as the stop is asked, while its job still runs'
        assert stopping.is_alive(), 'the stop waits for the job'
    finally:
        held.go.set()
        hold.stop()
    assert jobs == [('keywords', 'ql', False), ('meaning', 'ql', False)] and current() is None, (
        'once halted, no job starts', jobs)

    # ---- after a month without the service, every copy with a keyword index marks its vectors before any sweep
    def aged():
        """Every vector and every copy's daily mark 40 days old, and a vector no copy has."""
        old = int(time.time()) - 40 * 86400
        db = sqlite3.connect(indexer.store_path())
        db.execute('UPDATE vectors SET used = ?', (old,))
        db.execute("INSERT OR REPLACE INTO vectors VALUES ('orphan', 'fake', ?, 1.0, ?, 1)", (bytes(64), old))
        db.commit()
        db.close()
        for folder, _ in indexer.indexes():
            db = sqlite3.connect(os.path.join(folder, 'keywords.db'))
            db.execute("UPDATE meta SET value = ? WHERE key = 'touched'", (str(old),))
            db.commit()
            db.close()

    def orphan_gone():
        db = sqlite3.connect(indexer.store_path())
        try:
            return db.execute("SELECT 1 FROM vectors WHERE hash = 'orphan'").fetchone() is None
        finally:
            db.close()

    def have():                                     # qa in scope; qd and qe on disk only, each with vectors of its own
        return [indexer.Index(r, embedder=Fake()).counts()['vectors'] for r in (qa, qd, qe)]
    # every vector made first: qd's zebra.md has one of its own, and qa's keywords job below queues no vectors
    for r in (qa, qd):
        up_to_date = indexer.Index(r, embedder=Fake())
        up_to_date.update()
        up_to_date.embed_missing()
    for roots_first in (True, False):
        aged()
        before = have()
        month = indexing.Indexer(BASE, '1.0.1', embedder=Fake(), poll_s=0.1)
        if roots_first:
            month.set_roots([qa])
        month.start()
        assert wait_for(orphan_gone), 'the sweep ran'
        month.set_roots([qa])
        assert wait_for(lambda: month.progress()['job'] is None and not month.progress()['queue'])
        assert have() == before, (roots_first, before, have())
        month.stop()

    # ---- one index whose mark fails does not end the upkeep: it is logged and passed over, the sweep is not armed that
    # round, and the rescreen and finish_rescreen still run. An index of another version is left as it was: only the
    # indexer's update makes it again. In a cache of its own, the upkeep run here, on this thread
    os.environ['CODEINDEX_CACHE'] = upkeep = os.path.join(TMP, 'upkeep')
    try:
        qr, qo = os.path.realpath(many(TMP, 'qr', 2)), os.path.realpath(many(TMP, 'qo', 2))
        for r in (qr, qo):
            indexer.Index(r, embedder=Fake()).update()

        def ask(path, sql, *args):
            db = sqlite3.connect(path)
            try:
                got = db.execute(sql, args).fetchone()
                db.commit()
                return got
            finally:
                db.close()
        kq, ko = (os.path.join(indexer.cache_dir(r), 'keywords.db') for r in (qr, qo))
        ask(kq, 'UPDATE sections SET screened = 0')                  # screened under older rules: rescreened
        ask(indexer.store_path(), "INSERT INTO vectors VALUES ('unconfirmed', 'fake', ?, 1.0, ?, 0)", bytes(64),
            int(time.time()))                                       # confirmed by no section: finish_rescreen's
        ask(ko, "UPDATE meta SET value = '1' WHERE key = 'version'")
        other = "SELECT (SELECT value FROM meta WHERE key = 'version'), (SELECT COUNT(*) FROM meta WHERE key = " \
                "'touched'), (SELECT COUNT(*) FROM sections)"
        before = ask(ko, other)
        broken = os.path.join(upkeep, 'broken')                     # names a copy that is there, and holds no sections
        os.makedirs(broken)
        ask(os.path.join(broken, 'keywords.db'), 'CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT)')
        for k, v in (('root', TMP), ('version', str(indexer.VERSION))):
            ask(os.path.join(broken, 'keywords.db'), 'INSERT INTO meta VALUES (?, ?)', k, v)
        up = indexing.Indexer(upkeep, '1.0.1', embedder=Fake(), poll_s=0.1, reserve=0, power=os.path.join(TMP, 'none'))
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            assert up._upkeep(threading.Event()) is True
        assert 'the daily mark of %s failed' % TMP in said.getvalue(), said.getvalue()
        assert up._sweeping is False, 'a mark failed: the sweep is not armed this round'
        assert ask(kq, 'SELECT MIN(screened) FROM sections') == (indexer.RULES,), 'the rescreen ran'
        assert ask(indexer.store_path(), "SELECT COUNT(*) FROM vectors WHERE hash = 'unconfirmed'") == (0,), (
            'and finish_rescreen')
        assert before[0] == '1' and before[2] and ask(ko, other) == before, 'another version\'s index: as it was'
        shutil.rmtree(broken)                                       # every mark made: the sweep is armed
        assert up._upkeep(threading.Event()) is True and up._sweeping is True
    finally:
        os.environ['CODEINDEX_CACHE'] = BASE

    # ---- a failure in the log, the indexer's and the service's alike: the time, what failed, and the exception's type
    # and message, on one line, the message cut at 300 characters. Never its repr, which for a file that is not text
    # holds the file's bytes
    said = io.StringIO()
    with contextlib.redirect_stderr(said):
        indexing._log('reading notes.txt', UnicodeDecodeError('utf-8', b'\xffcredential-bytes', 0, 1, 'invalid start'))
        service._log('a search', ValueError('two\nlines ' + 'y' * 400))
    one, two = said.getvalue().splitlines()
    assert re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d reading notes\.txt failed: UnicodeDecodeError: 'utf-8' codec "
                        r"can't decode byte 0xff in position 0: invalid start", one), one
    assert 'credential' not in said.getvalue() and re.fullmatch(
        r'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d a search failed: ValueError: two lines y{290}', two), two
    # past the cap while running: moved to <log>.1 before the next line, and a new one begun; no line lost or cut
    rot = os.path.join(TMP, 'rotate')
    os.makedirs(rot)
    subprocess.run([sys.executable, '-c', 'import sys; sys.path.insert(0, %r)\nimport indexing\n'
                    'indexing.LOG_MAX = 2000\nindexing.log_to(%r)\nfor i in range(60):\n'
                    '    indexing._log("step %%02d" %% i, ValueError("x" * 40))\n'
                    % (os.path.join(HERE, '..', 'codeindex'), os.path.join(rot, 'service.log'))], check=True)
    logs = []
    for name in ('service.log.1', 'service.log'):
        with open(os.path.join(rot, name)) as f:
            logs.append(f.read())
    steps = [int(line.split(' ')[3]) for line in ''.join(logs).splitlines()]
    assert 2000 <= len(logs[0]) < 2100 and len(logs[1]) < 2000 and steps == list(range(steps[0], 60)), (logs, steps)
    MEANING = 'installed' if importlib.util.find_spec('fastembed') else 'not installed'

    def logged(cache):
        """The service's log in a cache, each line without its time."""
        with open(os.path.join(cache, 'service.log')) as f:
            return [line.split(' ', 2)[2] for line in f.read().splitlines()]

    # ---- the service: one per machine
    SVC = os.path.join(HERE, '..', 'codeindex', 'service.py')

    def start(cache, *args, env=None):
        e = dict(os.environ, CODEINDEX_CACHE=cache, CODEINDEX_POLL_S='0.1', CODEINDEX_REFRESH_S='0',
                 CODEINDEX_PYTHON='', CODEINDEX_MARKER='')
        e.update(env or {})
        p = subprocess.Popen([sys.executable, SVC, *args], stdout=subprocess.DEVNULL,
                             stderr=open(os.path.join(TMP, 'service.log'), 'a'), env=e)
        started.append(p)
        return p
    cache1 = os.path.join(TMP, 'svc1')
    sock = os.path.join(cache1, 'service.sock')
    ps = [start(cache1, '--version', '1.0.0') for _ in range(3)]
    assert wait_for(lambda: (call(sock, {'op': 'ping'}) or {}).get('ok'))
    assert wait_for(lambda: [p.poll() for p in ps].count(None) == 1), 'three starts: one runs'
    assert all(p.returncode == 0 for p in ps if p.poll() is not None)
    live = next(p for p in ps if p.poll() is None)
    lock = json.load(open(os.path.join(cache1, 'service.lock')))
    assert set(lock) == {'pid', 'version', 'python', 'meaning', 'started'} and (lock['pid'], lock['version']) == (
        live.pid, '1.0.0')
    assert oct(os.stat(sock).st_mode & 0o777) == '0o600'
    assert call(sock, {'op': 'ping'}) == {'ok': True, 'version': '1.0.0', 'pid': live.pid}
    # its log, the user's alone, begun once it holds the lock: the two starts that gave way wrote nothing there
    assert oct(os.stat(os.path.join(cache1, 'service.log')).st_mode & 0o777) == '0o600'
    assert logged(cache1) == ['service 1.0.0 started: pid %d, search by meaning %s' % (live.pid, MEANING)], (
        logged(cache1))
    # started where few files may be open at once (256, as on macOS), it may open more: it keeps a file of vectors mapped
    # for each repository a search goes across, for 10 minutes
    if os.path.exists('/proc/self/limits'):
        import resource
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        few = os.path.join(TMP, 'svc-few')
        resource.setrlimit(resource.RLIMIT_NOFILE, (256, hard))
        try:
            pf = start(few, '--version', '1.0.0')
        finally:
            resource.setrlimit(resource.RLIMIT_NOFILE, (soft, hard))
        assert wait_for(lambda: (call(os.path.join(few, 'service.sock'), {'op': 'ping'}) or {}).get('ok'))
        with open('/proc/%d/limits' % pf.pid) as f:
            line = next(x for x in f if x.startswith('Max open files'))
        assert int(line.split()[3]) == (4096 if hard == resource.RLIM_INFINITY else min(4096, hard)), line
        assert stop_service(few)
    assert (service.newer('0.7.45', '0.7.44') and service.newer('0.10.0', '0.9.9')
            and not service.newer('0.7.44', '0.7.44'))
    # the version every side compares is Agentic Works': the nearest package.json above the code named agentic-works
    # (the repository's root, the installed extension's), not the part's own, which does not follow the releases
    with open(os.path.join(HERE, '..', '..', '..', 'package.json'), encoding='utf-8') as f:
        works = json.load(f)
    with open(os.path.join(HERE, '..', 'package.json'), encoding='utf-8') as f:
        part = json.load(f)['version']
    assert works['name'] == 'agentic-works' and service.own_version() == works['version'], (
        service.own_version(), works['version'], part)
    # in a tree laid out as the extension installs it; a build of the part alone, which has no such manifest above it,
    # goes by its own; neither there: '0'
    write(TMP, 'built/package.json', json.dumps({'name': 'agentic-works', 'version': '2.4.6'}))
    write(TMP, 'built/parts/agents/package.json', json.dumps({'name': 'perch', 'version': '0.7.44'}))
    write(TMP, 'alone/package.json', json.dumps({'name': 'perch', 'version': '0.7.44'}))
    assert [service.own_version(os.path.join(TMP, d, 'codeindex'))
            for d in ('built/parts/agents', 'alone', 'none')] == ['2.4.6', '0.7.44', '0']

    # ---- a window's folders are indexed; a search finds a change at once
    write(cache1, 'windows/w1.json', json.dumps({'pid': os.getpid(), 'folders': [a], 'threads': 1,
                                                 'at': time.time()}))
    find = lambda q: call(sock, {'op': 'search', 'roots': [a], 'query': q, 'k': None, 'folder': None})['text']
    assert wait_for(lambda: 'src/gateway.py' in find('gateway setup'))
    write(a, 'docs/kiwi.md', '# Kiwi\n\nThe kiwi orchard ledger.\n')
    assert 'docs/kiwi.md' in find('kiwi orchard ledger')
    write(cache1, 'windows/stale.json', json.dumps({'pid': os.getpid(), 'folders': [b], 'threads': 1, 'at': 0}))
    os.utime(os.path.join(cache1, 'windows', 'stale.json'), (time.time() - 200, time.time() - 200))
    dead = subprocess.Popen([sys.executable, '-c', ''])
    dead.wait()
    write(cache1, 'windows/gone.json', json.dumps({'pid': dead.pid, 'folders': [b], 'threads': 1, 'at': 0}))
    assert [w['id'] for w in service.windows(cache1)] == ['w1'] and os.listdir(
        os.path.join(cache1, 'windows')) == ['w1.json']
    write(TMP, 'scope/windows/x.json', json.dumps({'pid': os.getpid(), 'folders': [a, b, c], 'threads': 2, 'at': 0}))
    write(TMP, 'scope/windows/y.json', json.dumps({'pid': os.getpid(), 'folders': [b], 'threads': 12, 'at': 0}))
    assert service.scope(os.path.join(TMP, 'scope'), {c: time.time(), TMP: time.time() - 700}) == (
        sorted(os.path.realpath(p) for p in (a, b, c)), 8), 'the highest threads, held to 8; a search 700 s ago is out'

    class Handed:                                       # what a poll hands the indexer
        paused = 'never'

        def set_roots(self, roots, off=()):
            self.roots = roots

        def set_paused(self, reason):
            self.paused = reason

        def set_threads(self, n):
            pass
    longer = service.Service('1.0.0', idle_s=1200, base=os.path.join(TMP, 'scope'), indexer=Handed(), embedder=Fake())
    longer._searched = {c: time.time() - 700}
    longer._poll()
    assert longer.indexer.roots == sorted(os.path.realpath(p) for p in (a, b, c)), 'idle 1200 s: 700 s ago is in'

    # ---- the world, in a running service: window files (old and new form), the switches, worktrees, the temp
    R = os.path.realpath
    wbase = os.path.join(TMP, 'world-cache')
    os.environ['CODEINDEX_CACHE'] = wbase
    sw_file = os.path.join(TMP, 'world-switches.json')
    os.environ['CODEINDEX_SWITCHES'] = sw_file
    os.environ['CODEINDEX_TEMP_DIRS'] = os.path.join(TMP, 'wtmp')
    os.makedirs(os.path.join(TMP, 'wtmp'))
    WW, SS, XX = os.path.join(TMP, 'WW'), os.path.join(TMP, 'SS'), os.path.join(TMP, 'XX')
    wa, wb = repo(WW, 'a'), repo(WW, 'b')
    wc = repo(SS, 'c')
    wx = repo(XX, 'x')

    def wfile(name, obj):
        write(wbase, 'windows/%s.json' % name, json.dumps(obj))

    def put_switches(obj):
        with open(sw_file + '.new', 'w') as f:
            json.dump(obj, f)
        os.replace(sw_file + '.new', sw_file)   # whole at once: a poll that finds it empty reads it as broken

    wk = lambda r: os.path.join(indexer.cache_dir(r, create=False), 'keywords.db')
    put_switches({})
    os.makedirs(wbase, exist_ok=True)
    wsvc = service.Service('1.0.0', poll_s=0.1, recheck_s=0.5, base=wbase, embedder=Fake())
    indexers.append(wsvc.indexer)
    wfile('one', {'pid': os.getpid(), 'at': time.time(), 'threads': 1, 'folders': [SS], 'workspaces': [WW]})
    wfile('old', {'pid': os.getpid(), 'at': time.time(), 'threads': 1, 'folders': [os.path.join(wx, 'src')]})
    wthread = threading.Thread(target=wsvc.serve, daemon=True)
    wthread.start()
    try:
        assert wait_for(lambda: wsvc.world and set(wsvc.world.copies) >= {R(wa), R(wb), R(SS), R(wc), R(wx)})
        assert wsvc.world.holders == sorted([R(SS), R(WW)]), wsvc.world.holders
        put_switches({'copies': {R(wa): False}})
        assert wait_for(lambda: R(wa) in wsvc.world.off and R(wa) not in wsvc.world.roots and not os.path.exists(wk(wa)))
        assert wait_for(lambda: indexer.indexed(wb))
        put_switches({'workspaces': {R(WW): False}, 'copies': {R(wb): True}})
        assert wait_for(lambda: R(wb) in wsvc.world.roots and R(wa) in wsvc.world.off)
        with open(sw_file, 'w') as f:
            f.write('{')
        assert wait_for(lambda: wsvc.indexer.progress()['paused'] == 'switches') and os.path.exists(wk(wb))
        assert wsvc.world.broken and R(wa) in wsvc.world.roots, 'every copy reads as on'
        with open(os.path.join(wbase, 'service.log')) as f:
            assert f.read().count('the search switches could not be read') == 1, 'said once'
        put_switches({})
        assert wait_for(lambda: wsvc.indexer.progress()['paused'] is None and not wsvc.world.broken)
        new = os.path.join(WW, 'b-new')
        git(wb, 'worktree', 'add', '-q', new)
        assert wait_for(lambda: R(new) in wsvc.world.roots)
        assert wait_for(lambda: indexer.indexed(new))
        git(wb, 'worktree', 'remove', new)
        assert wait_for(lambda: R(new) not in wsvc.world.copies and not os.path.exists(wk(new)))
        t = os.path.join(TMP, 'wtmp', 'b-t2')
        git(wb, 'worktree', 'add', '-q', t)
        assert wait_for(lambda: R(t) in wsvc.world.copies)
        assert R(t) not in wsvc.world.roots and wsvc.world.copies[R(t)].temp, 'temp: once searched'
        wsvc._searched[R(t)] = time.time()
        assert wait_for(lambda: R(t) in wsvc.world.roots)
    finally:
        wsvc._stopping = True
        wthread.join(15)
        wsvc.indexer.stop()
    os.environ['CODEINDEX_CACHE'] = os.path.join(TMP, 'cache')
    os.environ.pop('CODEINDEX_SWITCHES'); os.environ.pop('CODEINDEX_TEMP_DIRS')

    # ---- across.merge: by meaning, every hit by score; by keywords, by rank, a repository at a time
    entry = lambda n: scope.Entry('/' + n, 'checkout', None, False, n, n, True, 'none', None)
    hit = lambda sc: {'path': 'f', 'start': 1, 'end': 2, 'name': 'n', 'score': sc}
    A, B = entry('a'), entry('b')
    got = across.merge([(A, 'keywords', [hit(3.0), hit(1.0)]), (B, 'keywords', [hit(9.0), hit(0.5)])], 3)
    assert [(e.name, h['score']) for e, h in got] == [('b', 9.0), ('a', 3.0), ('b', 0.5)]
    got = across.merge([(A, 'meaning', [hit(0.4)]), (B, 'meaning', [hit(0.6), hit(0.5)])], 2)
    assert [h['score'] for _, h in got] == [0.6, 0.5]
    got = across.merge([(A, 'keywords', [hit(30.0)]), (B, 'meaning', [hit(0.2)])], 2)
    assert [e.name for e, _ in got] == ['b', 'a'], 'by meaning first, then by keywords'

    # ---- a search answers from the tab's own repository first, then the best of the others, each by name
    AC = os.path.join(TMP, 'AC')
    acbase = os.path.join(TMP, 'across-cache')
    os.environ['CODEINDEX_CACHE'] = acbase
    os.environ['CODEINDEX_SWITCHES'] = sw_file
    os.environ['CODEINDEX_TEMP_DIRS'] = os.path.join(TMP, 'wtmp')
    os.makedirs(os.path.join(AC, 'W'))
    os.makedirs(os.path.join(AC, 'elsewhere'))
    W = os.path.join(AC, 'W')

    def retrying(root, origin=None):
        write(root, 'retry.py', 'def retry_with_backoff(attempts):\n    """Retry a call, with backoff between tries."""\n    return attempts\n')
        if origin:
            git(root, 'remote', 'add', 'origin', 'https://%s.git' % origin)
        commit(root, 'retry')
        return root
    r1, r2 = retrying(repo(W, 'r1')), retrying(repo(W, 'r2'))
    write(r1, 'gone.py', 'def marmot():\n    """An ephemeral marmot."""\n    return 0\n')
    commit(r1, 'gone')
    git(r1, 'worktree', 'add', '-q', os.path.join(W, 'r1-wt'))
    retrying(repo(W, 'r3'), 'github.com/o1/r3')
    retrying(repo(W, 'r3-other'), 'github.com/o2/r3')
    wt1, r3, r3o = os.path.join(W, 'r1-wt'), os.path.join(W, 'r3'), os.path.join(W, 'r3-other')
    put_switches({})
    os.makedirs(acbase, exist_ok=True)
    svc = service.Service('1.0.0', poll_s=0.1, recheck_s=0.5, base=acbase, embedder=Fake())
    indexers.append(svc.indexer)
    write(acbase, 'windows/ac.json', json.dumps({'pid': os.getpid(), 'at': time.time(), 'threads': 2,
                                                 'folders': [], 'workspaces': [W]}))
    acthread = threading.Thread(target=svc.serve, daemon=True)
    acthread.start()
    try:
        allc = [r1, wt1, r2, r3, r3o]
        assert wait_for(lambda: all(indexer.indexed(c) for c in allc), 60)

        def quiet():
            p = svc.indexer.progress()
            return not p['job'] and not p['queue']
        assert wait_for(quiet, 60)
        # the index panel's totals (note 241): over the copies search keeps up to date, every one indexed with nothing
        # waiting, their indexes' counts summed, how many are searched by meaning (90% of their sections with a
        # vector), and none set aside or off
        totals = lambda: svc.answer({'op': 'totals'})
        held = [indexer.counts(c, model=Fake.model_name) for c in allc]     # the service's embedder's vectors
        assert all(h['files'] and h['sections'] for h in held), held
        assert totals() == {'meaning': True, 'totals': {'repositories': {
            'copies': 5, 'indexed': 5, 'files': sum(h['files'] for h in held),
            'sections': sum(h['sections'] for h in held), 'vectors': sum(h['vectors'] for h in held),
            'by_meaning': sum(1 for h in held if h['vectors'] >= 0.9 * h['sections']), 'with_sections': 5,
            'failed': 0, 'off': 0}}}, (totals(), held)
        ask = lambda here, **kw: svc.answer(dict({'op': 'search', 'here': here, 'query': 'retry backoff',
                                                  'roots': [here]}, **kw))['text']
        t = ask(r1)
        own, _, others = t.partition('From other repositories:\n')
        assert own.startswith('Files by relevance') and 'retry.py:' in own and R(r1) not in own, t
        assert 'indexed in r1' in own, 'own: relative paths, by name'
        assert 1 <= len(others.splitlines()) <= 3 and all(
            re.match(r'(r2|o1/r3|o2/r3): /', l) for l in others.splitlines()), t
        assert 'r1-wt' not in t, 'copies of one repository count once'
        assert ask(r1, repo='r3').startswith("Several repositories are called 'r3': o1/r3, o2/r3. Name one of them.")
        one = ask(r1, repo='O2/R3')
        assert one.startswith('Files by relevance') and 'indexed in o2/r3' in one and R(r3o) in one, one
        assert 'From other repositories' not in one
        assert ask(r1, repo='R2').startswith('Files by relevance') and 'indexed in r2' in ask(r1, repo='R2')
        assert ask(r1, repo='nope').startswith("No repository is called 'nope'. Some are: ")
        out = ask(os.path.join(AC, 'elsewhere'))
        assert out.startswith('Your folder, ') and 'is not indexed: it is in no workspace the Repos sidebar lists, ' \
            "nor a window's folder." in out, out
        assert 'across 4 repositories' in out and len([l for l in out.splitlines() if ': /' in l]) <= 8, out
        assert len([l for l in out.splitlines() if re.match(r'\S+: /', l)]) == 4, out
        # the copy switched off: its message, then the others'
        put_switches({'copies': {R(r1): False}})
        assert wait_for(lambda: ask(r1).startswith('Search is off for this copy (r1): it was turned off in its repo'))
        off = ask(r1)
        assert off.startswith("Search is off for this copy (r1): it was turned off in its repo's tab or a tab's "
                              "footer.\nFrom other repositories:\n"), off
        t = totals()['totals']['repositories']
        assert (t['copies'], t['indexed'], t['off']) == (3, 3, 2), t    # r1, and its worktree, which follows r1's switch
        put_switches({})
        assert wait_for(lambda: indexer.indexed(r1) and indexer.indexed(wt1) and quiet(), 60)
        # .codebaseignore '*'
        write(r2, '.codebaseignore', '*\n')
        assert ask(r2).startswith("Search is off for this repository: its .codebaseignore is '*'.\nFrom other repo"), ask(r2)
        os.remove(os.path.join(r2, '.codebaseignore'))
        # the copy used last answers for its repository (HEAD's log, to the second)
        write(r1, 'a.md', '# a\n')
        commit(r1, 'r1 last')
        assert wait_for(lambda: '%s/' % R(r1) in ask(r2, repo='r1'))
        time.sleep(1.1)
        write(wt1, 'b.md', '# b\n')
        commit(wt1, 'wt last')
        assert wait_for(lambda: '%s/' % R(wt1) in ask(r2, repo='r1'))
        assert wait_for(quiet, 60)
        ask(r1)
        reads = lambda: {p: svc._index(p).count_reads for p in (R(r2), R(r3))}
        before = reads()
        ask(r1)
        ask(r1)
        assert reads() == before, 'counts are read once per change'
        # the header's `how` covers own and the others shown: mixed reads as such
        class Stub:
            def __init__(self, mode):
                self.mode = mode

            def search(self, q, k):
                return self.mode, [{'path': 'x.py', 'start': 1, 'end': 2, 'name': 'x', 'score': 1.5}]

            def counts(self):
                return {'files': 1}
        def how(own_mode, other_mode):
            stub = lambda p: Stub(own_mode if p in (R(r1), R(wt1)) else other_mode)
            return across.search_across(r1, 'retry backoff', None, None, svc.world, stub, svc._ready,
                                        'KW').split(' (')[0]
        assert how('meaning', 'keywords') == ('Files by relevance, by meaning where the vectors are made, else by '
                                              'keywords')
        assert how('keywords', 'meaning') == how('meaning', 'keywords')
        assert how('meaning', 'meaning') == 'Files by relevance, by meaning'
        assert how('keywords', 'keywords') == 'Files by relevance, KW'
        # ---- the file list with a message (note 241, step 4): by meaning only, paths absolute, no check. The offline
        # suite has no model, so the service answers by keywords: no list. The meaning path goes through stub indexes
        files = lambda here, **kw: svc.answer(dict({'op': 'files', 'here': here, 'query': 'retry backoff', 'k': 5}, **kw))
        assert files(r1) == {'files': [], 'why': 'not by meaning'}, files(r1)
        import across as acr

        class Hits(Stub):
            def search(self, q, k):
                return self.mode, [{'path': 'p%d.py' % i, 'start': i, 'end': i + 9, 'name': 'x', 'score': self.top - i / 10}
                                   for i in range(8)] + [{'path': 'late.py', 'start': 1, 'end': 2, 'name': 'x', 'score': 0.0,
                                                          'unvectored': True}]
        def hits(mode, tops=None):
            def make(p):
                h = Hits(mode)
                h.top = (tops or {}).get(p, 0.9)
                return h
            return make
        got = acr.files_across(r1, 'retry', 5, svc.world, hits('meaning'))
        assert got['why'] is None and [f['path'] for f in got['files']] == [os.path.join(R(r1), 'p%d.py' % i) for i in range(5)], got
        assert got['files'][0] == {'path': os.path.join(R(r1), 'p0.py'), 'start': 0, 'end': 9, 'score': 0.9}
        assert len(acr.files_across(r1, 'retry', 2, svc.world, hits('meaning'))['files']) == 2
        assert acr.files_across(r1, 'retry', 5, svc.world, hits('keywords')) == {'files': [], 'why': 'not by meaning'}
        assert acr.files_across(r1, 'retry', 5, svc.world, lambda p: None) == {'files': [], 'why': 'not indexed'}
        # outside a repository: none. Ranking every repository's vectors took 77 s to 155 s on a machine of 158 copies
        # (2026-12-13), work the service would go on with long after the message went without it
        out = acr.files_across(os.path.join(AC, 'elsewhere'), 'retry', 5, svc.world, hits('meaning'))
        assert out == {'files': [], 'why': 'outside a repository'}, out
        asked = []
        acr.files_across(os.path.join(AC, 'elsewhere'), 'retry', 5, svc.world, lambda p: asked.append(p))
        assert asked == [], 'no index is opened for it'
        assert svc.answer({'op': 'files', 'here': 'rel', 'query': 'x'}) == {'error': 'here: an absolute folder'}
        put_switches({'copies': {R(r1): False}})
        assert wait_for(lambda: files(r1) == {'files': [], 'why': 'off'}, 15), files(r1)
        put_switches({})
        assert wait_for(lambda: indexer.indexed(r1) and indexer.indexed(wt1) and quiet(), 60)
        # a repository whose only copy is off: said so
        put_switches({'copies': {R(r2): False}})
        assert wait_for(lambda: ask(r1, repo='r2') == 'No copy of r2 can be searched: each is off or not indexed yet. '
                        'Use grep meanwhile.', 15), ask(r1, repo='r2')
        put_switches({})
        assert svc.answer({'op': 'search', 'here': 'rel/path', 'query': 'x', 'roots': ['/x']}) == {
            'error': 'here: an absolute folder'}
        assert 'no such' not in str(svc.answer({'op': 'search', 'query': 'retry backoff', 'roots': [r2]}))
        # ---- a new worktree answered from its sibling's index; every repository's state; a copy checked on demand
        time.sleep(1.1)
        write(r1, 'c.md', '# c\n')
        commit(r1, 'r1 newest')                             # r1 is the copy of its repository used last
        assert wait_for(lambda: '%s/' % R(r1) in ask(r2, repo='r1'))
        assert 'gone.py' in ask(r1, query='retry backoff marmot') and wait_for(quiet, 60)
        svc.indexer.stop()                                  # the new worktree's own index cannot be made meanwhile
        wt = os.path.join(W, 'r1-new')
        git(r1, 'worktree', 'add', '-q', '-b', 'feat', wt)
        os.unlink(os.path.join(wt, 'gone.py'))
        t = svc.answer({'op': 'search', 'here': wt, 'query': 'retry backoff marmot', 'roots': [wt]})['text']
        assert f"from {R(r1)}'s index on {scope.branch(r1)} while this worktree's is built: line numbers may differ here (" in t, t
        assert 'gone.py' not in t and re.search(r'^retry\.py:\d+-\d+', t, re.M), "the worktree's own paths"
        assert 'files indexed):' in t and 'From other repositories:' in t, t
        assert scope.branch(wt) == 'feat'
        svc.indexer.start()
        s = svc.answer({'op': 'status', 'here': r1, 'roots': [r1]})['text']
        assert s.startswith('Search: ') and re.search(r'^Repositories \(\d+\):$', s, re.M), s
        assert '\n- r1 (yours): keywords ready' in s and re.search(r'^- r2: ', s, re.M), s
        assert s.index('- r1 (yours)') < s.index('- r2: ') and 'Also left out: credentials' in s, s
        put_switches({'copies': {R(r2): False}})
        assert wait_for(lambda: '\n- r2: off' in svc.answer({'op': 'status', 'here': r1, 'roots': [r1]})['text'])
        assert svc.answer({'op': 'check', 'roots': [r1, r2]}) == {'ok': True, 'done': [True, False]}
        assert svc.answer({'op': 'check', 'roots': [AC]}) == {'ok': True, 'done': [False]}
        assert svc.answer({'op': 'status', 'roots': [r1]})['text'].startswith('Search: ')
        put_switches({})
    finally:
        svc._stopping = True
        acthread.join(15)
        svc.indexer.stop()
    os.environ['CODEINDEX_CACHE'] = os.path.join(TMP, 'cache')
    os.environ.pop('CODEINDEX_SWITCHES'); os.environ.pop('CODEINDEX_TEMP_DIRS')

    # ---- versions: a newer one stops an older service; an older one leaves a newer
    p2 = start(cache1, '--version', '1.0.1')
    assert live.wait(15) == 0 and wait_for(lambda: (call(sock, {'op': 'ping'}) or {}).get('version') == '1.0.1')
    assert start(cache1, '--version', '1.0.0').wait(10) == 0 and call(sock, {'op': 'ping'})['pid'] == p2.pid

    # ---- a stale socket after kill -9
    os.kill(p2.pid, signal.SIGKILL)
    p2.wait()
    assert os.path.exists(sock) and call(sock, {'op': 'ping'}) is None
    p4 = start(cache1, '--version', '1.0.1')
    assert wait_for(lambda: (call(sock, {'op': 'ping'}) or {}).get('pid') == p4.pid)
    assert call(sock, {'op': 'stop'}) == {'ok': True} and p4.wait(10) == 0 and not os.path.exists(sock)
    # each start and each stop, why it stopped: asked, by the newer version, then by the test; killed, none
    assert [line for line in logged(cache1) if ' started: ' in line or ' stopped: ' in line] == [
        'service 1.0.0 started: pid %d, search by meaning %s' % (live.pid, MEANING), 'service 1.0.0 stopped: asked',
        'service 1.0.1 started: pid %d, search by meaning %s' % (p2.pid, MEANING),
        'service 1.0.1 started: pid %d, search by meaning %s' % (p4.pid, MEANING), 'service 1.0.1 stopped: asked'], (
        logged(cache1))

    # ---- nothing wants it: it stops
    cache2 = os.path.join(TMP, 'svc2')
    assert start(cache2, '--version', '1.0.0', '--idle', '1').wait(15) == 0
    assert not os.path.exists(os.path.join(cache2, 'service.sock'))
    assert logged(cache2)[-1] == 'service 1.0.0 stopped: idle', logged(cache2)

    # ---- a log past about 1 MiB at start is moved to service.log.1, and a new one begun
    cache6 = os.path.join(TMP, 'svc6')
    write(cache6, 'service.log', 'x' * (1 << 20) + '\n')
    p6 = start(cache6, '--version', '1.0.0', '--idle', '1')
    assert p6.wait(15) == 0 and os.path.getsize(os.path.join(cache6, 'service.log.1')) == (1 << 20) + 1
    assert logged(cache6) == ['service 1.0.0 started: pid %d, search by meaning %s' % (p6.pid, MEANING),
                              'service 1.0.0 stopped: idle'], logged(cache6)

    # ---- SIGTERM: a clean stop, as one asked for, while its indexer has a copy to keep up to date
    cache4 = os.path.join(TMP, 'svc4')
    write(cache4, 'windows/w.json', json.dumps({'pid': os.getpid(), 'folders': [a], 'threads': 1, 'at': 0}))
    p8 = start(cache4, '--version', '1.0.0')
    assert wait_for(lambda: (call(os.path.join(cache4, 'service.sock'), {'op': 'ping'}) or {}).get('pid') == p8.pid)
    os.kill(p8.pid, signal.SIGTERM)
    assert p8.wait(10) == 0 and not os.path.exists(os.path.join(cache4, 'service.sock'))
    assert json.load(open(os.path.join(cache4, 'state.json')))['current'] is None
    assert logged(cache4)[-1] == 'service 1.0.0 stopped: SIGTERM', logged(cache4)

    # ---- started on the machine's Python with search by meaning installed: it moves onto the private one, once. Only
    # where this Python has no fastembed: with it, the service rightly stays where it is
    if importlib.util.find_spec('fastembed') is None:
        wrapper, count = os.path.join(TMP, 'venv-python'), os.path.join(TMP, 'execs')
        write(TMP, 'venv-python', '#!/bin/sh\necho x >> %s\nexec %s "$@"\n' % (count, sys.executable))
        os.chmod(wrapper, 0o755)
        write(TMP, 'installed.json', '{"ready": true}')
        cache3 = os.path.join(TMP, 'svc3')
        p7 = start(cache3, '--version', '1.0.0', env={'CODEINDEX_PYTHON': wrapper,
                                                      'CODEINDEX_MARKER': os.path.join(TMP, 'installed.json')})
        assert wait_for(lambda: (call(os.path.join(cache3, 'service.sock'), {'op': 'ping'}) or {}).get('pid')
                        == p7.pid)
        assert open(count).read() == 'x\n'

    # ---- the index panel's totals (note 241), from each copy's counts as indexer.counts reads them (stubbed here): a
    # copy searched by meaning once 90% of its sections have a vector; indexed, one with an index that waits for nothing
    # (neither queued nor the job, by the indexer's progress) and is not set aside; the copies switched off apart; none
    # before a poll has made a world; a failure answered as one
    class Progress:
        def progress(self):
            return {'failed': ['/w/b'], 'queue': [{'root': '/w/c', 'phase': 'keywords'}],
                    'job': {'root': '/w/g', 'phase': 'meaning'}}
    held = {'/w/a': {'files': 10, 'sections': 100, 'vectors': 90}, '/w/b': {'files': 5, 'sections': 50, 'vectors': 44},
            '/w/c': {'files': 2, 'sections': 0, 'vectors': 0}, '/w/d': None,
            '/w/g': {'files': 1, 'sections': 10, 'vectors': 9}}
    kept, models = (service.counts, service.indexed), []
    service.counts = lambda root, model: models.append(model) or held[root]
    service.indexed = lambda root: held[root] is not None
    try:
        tsvc = service.Service('1.0.0', indexer=Progress(), embedder=Fake())
        assert tsvc.answer({'op': 'totals'}) == {'meaning': True, 'totals': None}
        tsvc.world = type('World', (), {'roots': ['/w/a', '/w/b', '/w/c', '/w/d', '/w/g'], 'off': ['/w/e', '/w/f']})()
        got = tsvc.answer({'op': 'totals'})
        assert got == {'meaning': True, 'totals': {'repositories': {
            'copies': 5, 'indexed': 1, 'files': 18, 'sections': 160, 'vectors': 143, 'by_meaning': 2,
            'with_sections': 3, 'failed': 1, 'off': 2}}}, got
        assert set(models) == {Fake.model_name}, 'vectors counted for the model the service searches with'
        unavailable = service.Service('1.0.0', indexer=Progress(), embedder=Unavailable())
        unavailable.world = tsvc.world
        assert unavailable.answer({'op': 'totals'})['meaning'] is False
        tsvc.world = type('World', (), {'roots': None, 'off': []})()
        assert tsvc.answer({'op': 'totals'}) == {'error': 'failed'}
    finally:
        service.counts, service.indexed = kept

    # ---- in the answers: keyword hits without vectors, marked; the queue paused (in this process, on Task 4's copies)
    if sys.platform.startswith('linux'):
        qn = os.path.realpath(many(TMP, 'qn', 2))          # a fresh copy whose first job stopped the indexer twice
        with open(os.path.join(BASE, 'state.json'), 'w') as f:
            json.dump({'version': '1.0.0', 'current': {'root': qn, 'phase': 'keywords'}, 'crashes': {qn: 1},
                       'failed': []}, f)
        idx = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1, power=lap)   # on battery: no vectors made
        indexers.append(idx)
        idx.set_roots([qa])                                 # queued, and on battery kept there
        idx.start()
        assert wait_for(lambda: idx.progress()['paused'] == 'battery')
        svc = service.Service('1.0.0', indexer=idx, embedder=Fake())
        write(qd, 'walrus.md', '# Walrus\n\nwalrus tusk ledger\n')
        text = svc.search([qd], 'walrus tusk ledger')
        assert ('walrus.md' in text and text.rstrip().endswith('(by keywords, no vector yet)')
                and 'paused: on battery' in text), text
        # set aside before a pass of it was through: shown as failed, never as being built
        text = svc.search([qn], 'note')
        assert text == 'Search is set aside for this repository: it stopped the indexer twice. Use grep.', text
        # the status of one copy and of several: a copy's place in the queue, a copy set aside, the queue paused
        assert wait_for(lambda: [j['root'] for j in idx.progress()['queue']] == [os.path.realpath(qa)])
        text = svc.status([qa])
        assert (', 1st in the queue; indexing paused: on battery. Left out by .codebaseignore: nothing; also '
                'credentials (') in text, text
        text = svc.status([qa, qn])
        aside = '\n- qn: set aside: it stopped the indexer twice; indexing paused: on battery\nAlso left out: '
        assert text.startswith('Search by folder:\n- qa: ') and aside in text, text
        text = service.Service('1.0.0', indexer=idx, embedder=Unavailable()).status([qa])
        assert text.endswith('what git ignores. The embedding runtime is not installed. Indexes under %s.' % BASE), text
        idx.stop()
        idx = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1, reserve=1 << 60)
        indexers.append(idx)
        idx.start()
        assert wait_for(lambda: idx.progress()['paused'] == 'disk')
        svc = service.Service('1.0.0', indexer=idx, embedder=Fake())
        assert 'indexing paused: under 2 GiB free' in svc.search([qd], 'zebra')
        # a copy counts as indexed once a keyword pass of it is through without giving way: until then it is being
        # built, and the answer says the queue is paused
        qj, asked = many(TMP, 'qj', 30), []
        indexer.Index(qj, embedder=Fake()).update(should_yield=lambda: asked.append(1) or len(asked) > 5)
        building = 'The index is being built; indexing paused: under 2 GiB free. Use grep meanwhile.'
        text = svc.search([qj], 'note')
        assert text == building, 'a first pass that gave way: ' + text
        text = svc.search([many(TMP, 'qk', 2)], 'note')
        assert text == building, 'a fresh copy: ' + text
        text = svc.search([qd, qj], 'zebra')
        assert ' indexed in 1 folder; qj being built; indexing paused: under 2 GiB free):\n' in text, text
        # another version's keyword index is never answered from, not even through the Index a search kept
        db = sqlite3.connect(os.path.join(indexer.cache_dir(qd), 'keywords.db'))
        db.execute("UPDATE meta SET value = '1' WHERE key = 'version'")
        db.commit()
        db.close()
        text = svc.search([qd], 'zebra')
        assert text == building, text
        idx.stop()
        # paused by the user (from the footer's index panel, or the status bar): a file beside the indexes
        open(os.path.join(BASE, 'paused'), 'w').close()
        try:
            idx = indexing.Indexer(BASE, '1.0.0', embedder=Fake(), poll_s=0.1)
            indexers.append(idx)
            idx.set_roots([qa])
            idx.start()
            assert wait_for(lambda: idx.progress()['paused'] == 'user')
            assert wait_for(lambda: [j['root'] for j in idx.progress()['queue']] == [os.path.realpath(qa)])
            text = service.Service('1.0.0', indexer=idx, embedder=Fake()).status([qa])
            assert ', 1st in the queue; indexing paused by the user. Left out' in text, text
            idx.stop()
        finally:
            os.unlink(os.path.join(BASE, 'paused'))

    # ---- the tabs' servers (server.py): each call passed to the service, by keywords from disk meanwhile
    def mcp(root, *msgs, env=None, cwd=None):
        """A tab's server for a root, or a list of them, run once on this Python (no fastembed: keywords): the messages
        sent, the answer to each with an id read, its exit awaited. The service it starts when none is there runs on
        this environment, in the cache `env` names."""
        e = dict(os.environ, CODEINDEX_PYTHON='', CODEINDEX_MARKER='', CODEINDEX_POLL_S='0.1', CODEINDEX_REFRESH_S='0')
        e.update(env or {})
        p = subprocess.Popen([sys.executable, SERVER] + ([root] if isinstance(root, str) else list(root)),
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=e, cwd=cwd)
        started.append(p)
        out = []
        for m in msgs:
            p.stdin.write(json.dumps(m) + '\n')
            p.stdin.flush()
            if 'id' in m:
                line = p.stdout.readline()
                assert line, 'the server ended: ' + p.communicate(timeout=20)[1]
                out.append(json.loads(line))
        err = p.communicate(timeout=20)[1]          # its stdin closed: it ends
        assert p.returncode == 0, err
        return out

    tool = lambda i, name, args: {'jsonrpc': '2.0', 'id': i, 'method': 'tools/call',   # noqa: E731
                                  'params': {'name': name, 'arguments': args}}
    said = lambda r: r['result']['content'][0]['text']                                   # noqa: E731

    def settled(ask, timeout=20):
        """A search that may come while the service starts, or while it builds a copy's first keyword index, asked
        again until its answer is not `being built`: that answer."""
        got = []
        assert wait_for(lambda: got.append(ask()) or 'being built' not in got[-1], timeout, 0.2), got[-1:]
        return got[-1]

    # ---- a service that never answers: the tab's search answers by keywords from disk, and no second service starts
    SERVER = os.path.join(HERE, '..', 'codeindex', 'server.py')
    cache4 = os.path.join(TMP, 'hung')
    subprocess.run([sys.executable, SERVER, '--index', a], env=dict(os.environ, CODEINDEX_CACHE=cache4), check=True,
                   capture_output=True)
    hung = socket.socket(socket.AF_UNIX)
    hung.bind(os.path.join(cache4, 'service.sock'))
    hung.listen(4)
    t = time.time()
    out = mcp(a, {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'codebase_search',
              'arguments': {'query': 'gateway setup'}}},
              env={'CODEINDEX_CACHE': cache4, 'CODEINDEX_ASK_TIMEOUT_S': '1'})
    text = out[0]['result']['content'][0]['text']
    assert 'src/gateway.py' in text and 'the search service is not answering' in text and time.time() - t < 5, text
    lock = indexer.Lock(os.path.join(cache4, 'service.lock'))
    assert lock.acquire(), 'no service was started'
    lock.release()
    hung.close()

    # ---- without local sockets, a tab's server says so
    import server as tabserver
    tabserver.SUPPORTED = False
    r = tabserver.handle({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'codebase_search',
                          'arguments': {'query': 'x'}}}, [a])
    assert r['result']['content'][0]['text'] == 'Codebase search does not run on Windows.'
    tabserver.SUPPORTED = True

    # ---- inside Agentic Works ($CODEINDEX_HERE) a tab's server says where the tab works, and adds the repository a
    # search is narrowed to; outside it, as before. A stand-in service records the requests.
    hcache = os.path.join(TMP, 'here')
    os.makedirs(hcache)
    seen = []
    standin = socket.socket(socket.AF_UNIX)
    standin.bind(os.path.join(hcache, 'service.sock'))
    standin.listen(4)

    def standin_loop():
        while True:
            try:
                conn, _ = standin.accept()
            except OSError:
                return
            # a tab's server that ends soon after it starts can go before its ping is sent, or answered: the next one
            # is still taken (on a busy machine the stand-in ended here, and the status request below went unanswered)
            with conn, contextlib.suppress(OSError):
                line = conn.makefile().readline()
                if not line:
                    continue
                req = json.loads(line)
                if req.get('op') != 'ping':
                    seen.append(req)
                conn.sendall((json.dumps({'text': 'ok', 'ok': True, 'version': '999'}) + '\n').encode())
    threading.Thread(target=standin_loop, daemon=True).start()
    for said_first in (b'', b'{"op": "ping"}\n'):
        with socket.socket(socket.AF_UNIX) as gone:
            gone.connect(os.path.join(hcache, 'service.sock'))
            gone.sendall(said_first)
    hr = {'CODEINDEX_CACHE': hcache}
    r = mcp([], {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'},
            tool(2, 'codebase_search', {'query': 'q', 'repo': 'r2'}), env=dict(hr, CODEINDEX_HERE=a))
    assert seen[-1] == {'op': 'search', 'here': a, 'roots': [a], 'query': 'q', 'k': None, 'repo': 'r2'}, seen
    props = r[0]['result']['tools'][0]['inputSchema']['properties']
    assert 'repo' in props and 'folder' not in props and props['top_k']['maximum'] == 20, props
    mcp([], tool(1, 'codebase_status', {}), env=dict(hr, CODEINDEX_HERE=a))
    assert seen[-1] == {'op': 'status', 'here': a, 'roots': [a]}, seen[-1]
    mcp([b], tool(1, 'codebase_search', {'query': 'q', 'top_k': 3}), env=dict(hr, CODEINDEX_HERE=a))
    assert seen[-1]['here'] == a and seen[-1]['roots'] == [b] and seen[-1]['k'] == 3, 'its arguments are its roots'
    mcp([], tool(1, 'codebase_search', {'query': 'q'}), env=hr, cwd=a)
    assert 'here' not in seen[-1] and seen[-1]['roots'] == [os.path.realpath(a)] and 'repo' not in seen[-1], (
        'outside Agentic Works: as today ' + json.dumps(seen[-1]))
    standin.close()
    # the service down: from the tab's own copy only, saying the others wait
    subprocess.run([sys.executable, SERVER, '--index', a], env=dict(os.environ, CODEINDEX_CACHE=os.path.join(TMP, 'nobody')),
                   check=True, capture_output=True)
    saved_env = dict(os.environ)
    starts_h, start_h = [], tabserver.start_service
    tabserver.start_service = lambda: starts_h.append(1) or True
    os.environ.update(CODEINDEX_CACHE=os.path.join(TMP, 'nobody'), CODEINDEX_HERE=os.path.join(a, 'src'))
    try:
        text = said(tabserver.handle(tool(1, 'codebase_search', {'query': 'gateway setup'}), [b]))
        assert text.startswith('Files by relevance, by keywords from the index on disk; the search service is '
                               'starting (') and 'src/gateway.py' in text and text.endswith(
            '\nOther repositories were not searched: they wait for the search service.'), text
        assert os.path.basename(b) not in text.replace(os.path.basename(a), ''), 'its own copy only: ' + text
    finally:
        tabserver.start_service = start_h
        os.environ.clear()
        os.environ.update(saved_env)

    # ---- --status: the queue, set aside, paused, and whether the service runs
    cache5 = os.path.join(TMP, 'svc5')
    write(cache5, 'progress.json', json.dumps({'at': time.time(), 'version': '1', 'pid': 1, 'paused': 'battery',
                                               'job': None,
                                               'queue': [{'root': os.path.realpath(b), 'phase': 'keywords'},
                                                         {'root': os.path.realpath(a), 'phase': 'meaning'}],
                                               'failed': [os.path.realpath(c)]}))
    st = json.loads(subprocess.run([sys.executable, SERVER, '--status', a, b, c], capture_output=True, text=True,
                                   env=dict(os.environ, CODEINDEX_CACHE=cache5)).stdout)
    assert [(f['queued'], f['failed'], f['paused']) for f in st['folders']] == [(2, False, 'battery'),
                                                                                (1, False, 'battery'),
                                                                                (None, True, 'battery')]
    assert st['service'] is False

    # ---- a tab's server, MCP over stdio. Its first search starts the service in the block's cache, and is answered
    # from disk meanwhile; once the service is up, it answers every call
    root = repo(TMP, 'one')                         # as the indexer's tests leave theirs: gatewaySetup alone, no script
    write(root, 'src/gateway.py', 'def gatewaySetup(url):\n    """Point the client at the gateway, and log it."""\n'
          '    return url\n')
    os.remove(os.path.join(root, 'scripts/untracked_tool.sh'))
    m1 = {'CODEINDEX_CACHE': os.path.join(TMP, 'mcp1')}
    settled(lambda: said(mcp(root, tool(1, 'codebase_search', {'query': 'gateway setup'}), env=m1)[0]))
    r = mcp(root,
            {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18'}},
            {'jsonrpc': '2.0', 'method': 'notifications/initialized'},
            {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'},
            tool(3, 'codebase_search', {'query': 'gateway setup', 'top_k': 2}),
            tool(4, 'codebase_status', {}),
            tool(5, 'codebase_search', {'query': '  '}),
            tool(6, 'nothing_here', {}),
            {'jsonrpc': '2.0', 'id': 7, 'method': 'resources/list'}, env=m1)
    assert r[0]['result']['protocolVersion'] == '2025-06-18' and 'codebase_search' in r[0]['result']['instructions']
    tools = r[1]['result']['tools']
    assert [t['name'] for t in tools] == ['codebase_search', 'codebase_status'] and all(
        t['annotations']['readOnlyHint'] for t in tools)
    found = said(r[2])                              # the service's answers, not those from disk meanwhile
    assert (found.startswith('Files by relevance, by keywords') and 'on disk' not in found
            and 'src/gateway.py:1-3  gatewaySetup' in found), found
    assert said(r[3]).startswith('Search: by keywords. 4 files') and 'on disk' not in said(r[3]), r[3]
    assert ' also credentials (' in said(r[3]), 'the agent is told credentials are left out'
    assert r[4]['result']['isError'] and r[5]['result']['isError'] and r[6]['error']['code'] == -32601
    # the tool list never depends on the index: the same text before and after it is built (it is in the cached prefix)
    assert json.dumps(tools) == json.dumps(mcp(root, {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'},
                                               env=m1)[0]['result']['tools'])
    # a repository that says no: the tool stays, and says so
    write(root, '.codebaseignore', '*\n')
    r = mcp(root, tool(1, 'codebase_search', {'query': 'gateway'}), env=m1)
    assert 'Search is off for this repository' in said(r[0]), r
    os.remove(os.path.join(root, '.codebaseignore'))
    assert stop_service(m1['CODEINDEX_CACHE'])

    # ---- a file changed between two searches of one tab's server: the service's check of the copy re-indexes it
    # before answering, so the change is found by keywords at once (its vectors follow in the background)
    p = subprocess.Popen([sys.executable, SERVER, root], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True,
                         env=dict(os.environ, CODEINDEX_CACHE=os.path.join(TMP, 'mcp2'), CODEINDEX_PYTHON='',
                                  CODEINDEX_MARKER='', CODEINDEX_POLL_S='0.1', CODEINDEX_REFRESH_S='0'))
    started.append(p)

    def search(q):
        p.stdin.write(json.dumps(tool(1, 'codebase_search', {'query': q, 'top_k': 3})) + '\n')
        p.stdin.flush()
        return said(json.loads(p.stdout.readline()))
    assert 'src/gateway.py' not in settled(lambda: search('rotate the signing keys')), 'not there yet'
    write(root, 'src/gateway.py', 'def gatewaySetup(url):\n    return url\n\n\ndef rotateSigningKeys():\n'
          '    # Rotate the signing keys.\n    return 2\n')
    t = search('rotate the signing keys')
    assert 'src/gateway.py:5-7  rotateSigningKeys' in t, 'the change, in the very next search: ' + t
    err = p.communicate(timeout=20)[1]
    assert p.returncode == 0, err
    assert stop_service(os.path.join(TMP, 'mcp2'))

    # ---- several folders at once: an index each, searched together, paths the agent can open from anywhere, a folder's
    # own .codebaseignore honoured, the status by folder
    other2 = repo(TMP, 'three')
    write(other2, 'docs/firewall.md', '# Firewall\n\nThe package-install guard blocks a developer.\n')
    m3 = {'CODEINDEX_CACHE': os.path.join(TMP, 'mcp3')}
    settled(lambda: said(mcp([root, other2], tool(1, 'codebase_search', {'query': 'gateway setup'}), env=m3)[0]))
    r = mcp([root, other2],
            tool(1, 'codebase_search', {'query': 'gateway setup', 'top_k': 4}),
            tool(2, 'codebase_search', {'query': 'package install guard blocks', 'top_k': 2}),
            tool(3, 'codebase_status', {}), env=m3)
    t1 = said(r[0])
    # gatewaySetup, as the change above left it
    assert 'in 2 folders' in t1 and os.path.join(root, 'src/gateway.py') + ':1-2' in t1 and 'on disk' not in t1, t1
    assert all(l.startswith('/') for l in t1.split('\n')[1:]), 'several folders: absolute paths\n' + t1
    t2 = said(r[1])
    assert os.path.join(other2, 'docs/firewall.md') in t2, t2
    t3 = said(r[2])
    assert (t3.startswith('Search by folder:\n- one: by keywords. 4 files') and '\n- three: by keywords.' in t3
            and 'on disk' not in t3), t3
    write(other2, '.codebaseignore', '*\n')
    r = mcp([root, other2], tool(1, 'codebase_search', {'query': 'package install guard blocks', 'top_k': 2}),
            tool(2, 'codebase_status', {}), env=m3)
    assert os.path.join(other2, 'docs/firewall.md') not in said(r[0]), 'a folder that says no is left out'
    assert '- three: off (.codebaseignore is *)' in said(r[1])
    # one folder by name, and a name that is no folder; the default number of hits grows with the folders
    os.remove(os.path.join(other2, '.codebaseignore'))
    r = mcp([root, other2],
            tool(1, 'codebase_search', {'query': 'gateway setup', 'folder': 'three', 'top_k': 5}),
            tool(2, 'codebase_search', {'query': 'gateway setup', 'folder': 'nowhere'}), env=m3)
    t = said(r[0])
    assert ', in three' in t.split('\n')[0] and all(l.startswith(other2) for l in t.split('\n')[1:]), (
        'that folder only\n' + t)
    assert said(r[1]) == "No workspace folder is called 'nowhere'. The folders: one, three.", r[1]
    assert [service.default_k(n) for n in (1, 2, 3, 12)] == [5, 5, 8, 8]
    r = mcp([root, root], tool(1, 'codebase_status', {}), env=m3)
    assert said(r[0]).startswith('Search: by keywords. 4 files') and 'on disk' not in said(r[0]), (
        'the same folder twice is one folder: ' + said(r[0]))
    assert stop_service(m3['CODEINDEX_CACHE'])

    # ---- what the indexes hold, for the panel the footer opens: --status reads their files, builds nothing, and says
    # when another process holds a folder's lock
    m4 = os.path.join(TMP, 'mcp4')
    subprocess.run([sys.executable, SERVER, '--index', root, other2], env=dict(os.environ, CODEINDEX_CACHE=m4),
                   check=True, capture_output=True)

    def in_m4(r):                                   # a folder's place in that cache
        return os.path.join(m4, os.path.basename(indexer.cache_dir(r, create=False)))
    fresh = os.path.join(TMP, 'fresh')
    os.makedirs(fresh)
    lock = indexer.Lock(os.path.join(in_m4(other2), 'update.lock'))
    assert lock.acquire()
    p = subprocess.run([sys.executable, SERVER, '--status', root, other2, fresh], capture_output=True, text=True,
                       env=dict(os.environ, CODEINDEX_CACHE=m4))
    lock.release()
    assert p.returncode == 0, p.stderr
    st = json.loads(p.stdout.strip().split('\n')[-1])
    one, three, nothing = st['folders']
    assert st['meaning'] is False and [f['name'] for f in st['folders']] == ['one', 'three', 'fresh'], st
    assert (one['built'] and one['files'] == 4 and one['sections'] > 0 and one['vectors'] == 0
            and isinstance(one['updated'], int) and not one['updating'] and not one['embedding']), one
    assert (three['built'] and three['updating'] and not three['embedding'] and three['ignore'] == []
            and not three['off']), three
    assert nothing == {'name': 'fresh', 'root': fresh, 'off': False, 'built': False, 'files': 0, 'sections': 0,
                       'vectors': 0, 'updated': None, 'updating': False, 'embedding': False, 'ignore': [],
                       'queued': None, 'failed': False, 'paused': None}, nothing
    assert not os.path.exists(in_m4(fresh)), 'status builds nothing, not even the place for it'
    assert tabserver.status_json([root, root])['folders'][0]['name'] == root, (
        'two folders of one name: told apart by their paths')
    # built is whether a copy counts as indexed (indexer.indexed): not for an index of another version, nor one whose
    # first pass has not gone through; each still says what it holds, and is left as it was, read and not made again

    def held(path):
        db = sqlite3.connect(path)
        try:
            return db.execute("SELECT (SELECT value FROM meta WHERE key = 'version'), "
                              "(SELECT COUNT(*) FROM meta WHERE key = 'updated'), (SELECT COUNT(*) FROM files), "
                              "(SELECT COUNT(*) FROM sections)").fetchone()
        finally:
            db.close()
    kws = [os.path.join(in_m4(r), 'keywords.db') for r in (root, other2)]
    setups = ("DELETE FROM meta WHERE key = 'updated'", "UPDATE meta SET value = '1' WHERE key = 'version'")
    for path, sql in zip(kws, setups):
        db = sqlite3.connect(path)
        db.execute(sql)
        db.commit()
        db.close()
    before = [held(p) for p in kws]
    assert [b[:2] for b in before] == [(str(indexer.VERSION), 0), ('1', 1)] and all(b[2] and b[3] for b in before)
    for suffix in ('', '-wal', '-shm'):             # no store: no vectors, and none is made
        if os.path.exists(os.path.join(m4, 'vectors.db' + suffix)):
            os.remove(os.path.join(m4, 'vectors.db' + suffix))
    p = subprocess.run([sys.executable, SERVER, '--status', root, other2], capture_output=True, text=True,
                       env=dict(os.environ, CODEINDEX_CACHE=m4))
    st = json.loads(p.stdout.strip().split('\n')[-1])
    assert [(f['built'], f['files'], f['sections'], f['vectors']) for f in st['folders']] == [
        (False,) + b[2:] + (0,) for b in before], st
    assert [held(p) for p in kws] == before, 'left as they were'
    assert not os.path.exists(os.path.join(m4, 'vectors.db')), 'read only: no store is made'

    # ---- the service down at the first search: the tab's server starts it, in a session of its own and in the root
    # folder (it holds no project's folder open, and a cache named from the tab's folder is made absolute for it), at
    # most once in 30 seconds, and answers from the indexes on disk meanwhile (in this process, on a cache of its own)
    down = os.path.join(TMP, 'down')
    subprocess.run([sys.executable, SERVER, '--index', a], env=dict(os.environ, CODEINDEX_CACHE=down), check=True,
                   capture_output=True)
    saved, here = dict(os.environ), os.getcwd()
    os.chdir(TMP)
    os.environ.update(CODEINDEX_CACHE='down', CODEINDEX_POLL_S='0.1', CODEINDEX_PYTHON='', CODEINDEX_MARKER='')
    try:
        text = said(tabserver.handle(tool(1, 'codebase_search', {'query': 'gateway setup'}), [a]))
        assert text.startswith('Files by relevance, by keywords from the index on disk; the search service is '
                               'starting (') and '\nsrc/gateway.py:' in text, text
        sock = os.path.join(down, 'service.sock')
        assert wait_for(lambda: (call(sock, {'op': 'ping'}) or {}).get('ok')), 'started, on the cache made absolute'
        pid = call(sock, {'op': 'ping'})['pid']
        assert os.getsid(pid) == pid, 'a session of its own: it outlives the tab, and is never waited on'
        if os.path.isdir('/proc/%d' % pid):          # where a process's folder can be read (Linux)
            assert os.readlink('/proc/%d/cwd' % pid) == '/', 'in the root folder, not the tab\'s'
        failed = call(sock, {'op': 'search', 'roots': [a], 'query': 'gateway', 'k': 'many'})
        assert failed.get('error') is True and failed['text'].startswith('codebase_search failed: '), (
            'a call that failed in the service is marked so: ' + json.dumps(failed))
        st = json.loads(subprocess.run([sys.executable, SERVER, '--status', a], capture_output=True, text=True,
                                       env=dict(os.environ, CODEINDEX_CACHE=down)).stdout)
        assert st['service'] is True, '--status: the service runs'
        assert tabserver.start_service() is False, 'not again within 30 seconds'
        text = said(tabserver.handle(tool(2, 'codebase_status', {}), [a]))
        assert text.startswith('Search: by keywords. ') and 'search service' not in text, 'the service answers: ' + text
    finally:
        os.chdir(here)
        os.environ.clear()
        os.environ.update(saved)
    assert stop_service(down)

    # ---- what a tab's server makes of the socket: a service gone before it answered is down (it is started again);
    # a reply that is not JSON is no answer (one is there: none is started)
    fakes = os.path.join(TMP, 'fakes')
    os.makedirs(fakes)

    def fake(reply):
        """A socket in `fakes` that takes one request, then answers `reply`, or with None closes unanswered."""
        path = os.path.join(fakes, 'service.sock')
        if os.path.exists(path):
            os.unlink(path)
        srv = socket.socket(socket.AF_UNIX)
        srv.bind(path)
        srv.listen(1)

        def one():
            conn, _ = srv.accept()
            with conn:
                conn.recv(65536)
                if reply is not None:
                    conn.sendall(reply)
            srv.close()
        threading.Thread(target=one, daemon=True).start()
    os.environ['CODEINDEX_CACHE'] = fakes
    try:
        fake(None)
        assert tabserver.ask({'op': 'ping'}, 2) == (None, 'down')
        fake(b'not JSON\n')
        assert tabserver.ask({'op': 'ping'}, 2) == (None, 'slow')
        fake(b'{"ok": true}\n')
        assert tabserver.ask({'op': 'ping'}, 2) == ({'ok': True}, 'ok')
        # a service of an older version is replaced: the tab's server starts its own, which stops it (service.py); one
        # of the same version is left be
        starts, start = [], tabserver.start_service
        tabserver.start_service = lambda: starts.append(1) or True
        try:
            fake(b'{"ok": true, "version": "0.0.1", "pid": 1}\n')
            tabserver._look()
            fake(json.dumps({'ok': True, 'version': service.own_version(), 'pid': 1}).encode() + b'\n')
            tabserver._look()
        finally:
            tabserver.start_service = start
        assert starts == [1], 'an older version: a start; ours: none'
        # the service's error answers reach the agent as errors: a call that failed in it, and a request it refused
        fake(b'{"text": "codebase_search failed: x", "error": true}\n')
        r = tabserver.handle(tool(1, 'codebase_search', {'query': 'x'}), [a])
        assert r['result'].get('isError') is True and said(r) == 'codebase_search failed: x', r
        fake(b'{"error": "no such op: 1"}\n')
        r = tabserver.handle(tool(2, 'codebase_status', {}), [a])
        assert r['result'].get('isError') is True and said(r) == 'codebase_search failed: no such op: 1', r
    finally:
        os.environ['CODEINDEX_CACHE'] = saved['CODEINDEX_CACHE']

    # ---- the answers from disk: a copy only once it counts as indexed (one whose first pass gave way is being built),
    # merged by rank, a copy at a time, in the service's words
    qx, qy, asked = many(TMP, 'qx', 30), many(TMP, 'qy', 3), []
    indexer.Index(qx).update(should_yield=lambda: asked.append(1) or len(asked) > 5)
    indexer.Index(qy).update()
    building = 'The index is being built. Use grep meanwhile.'
    assert tabserver.fallback([qx], 'note', None, None, 'starting') == building
    assert tabserver.fallback([fresh], 'note', None, None, 'starting') == building, 'no index on disk at all'
    text = tabserver.fallback([qy, qx, os.path.join(TMP, 'nowhere')], 'note', 2, None, 'slow')
    assert text.startswith('Files by relevance, by keywords from the index on disk; the search service is not '
                           'answering (3 files indexed in 1 folder; no index for nowhere; qx being built):\n'), text
    assert len(text.split('\n')) == 3 and len(tabserver.fallback([qy], 'note', None, None, 'slow').split('\n')) == 4
    assert tabserver.fallback([qy, qx], 'note', None, 'nowhere', 'slow') == (
        "No workspace folder is called 'nowhere'. The folders: qy, qx.")
    # nothing matched: still said how, and over what, the search went, or the agent takes it for every repository
    # (2026-12-18: a tab outside any repository was told only "Nothing matched", its own folder alone searched). The
    # other repositories, not searched, are said to be so after the answer, whatever it is: after the count of files,
    # which is the tab's own copy's, and after an answer that searched nothing
    others = '\nOther repositories were not searched: they wait for the search service.'
    text = tabserver.fallback([qy], 'zebra quagga', None, None, 'slow', True)
    assert text == ('Nothing matched, by keywords from the index on disk; the search service is not answering (3 files '
                    'indexed). Try other words, or grep for a name.' + others), text
    text = tabserver.fallback([qy], 'note', None, None, 'slow', True)
    assert text.startswith('Files by relevance, by keywords from the index on disk; the search service is not '
                           'answering (3 files indexed):\n') and text.endswith(others), text
    assert tabserver.fallback([qx], 'note', None, None, 'starting', True) == building + others
    text = tabserver.fallback_status([qy], 'slow')
    assert text.startswith('Search: by keywords. 3 files, ') and text.endswith(
        ' Search is by keywords from the indexes on disk while the search service is not answering. Indexes under '
        '%s.' % os.environ['CODEINDEX_CACHE']), text
    assert tabserver.fallback_status([qx], 'starting') == building

    # ---- set aside, from disk: a copy the indexer set aside (progress.json, as --status reads it) is said to be so
    # while the service is starting, alone and beside a copy that answers; the rest of progress.json is the service's
    aside = os.path.join(TMP, 'aside')
    os.environ['CODEINDEX_CACHE'] = aside
    try:
        indexer.Index(qy).update()
        write(aside, 'progress.json', json.dumps({'at': time.time(), 'version': '1', 'pid': 1, 'paused': 'battery',
                                                  'job': None, 'queue': [{'root': os.path.realpath(qy),
                                                                          'phase': 'meaning'}],
                                                  'failed': [os.path.realpath(qx)]}))
        set_aside = 'Search is set aside for this repository: it stopped the indexer twice. Use grep.'
        text = tabserver.fallback([qx], 'note', None, None, 'starting')
        assert text == set_aside, text
        text = tabserver.fallback_status([qx], 'starting')
        assert text == set_aside, text
        text = tabserver.fallback([qy, qx], 'note', None, None, 'slow')
        assert text.split('\n')[0] == ('Files by relevance, by keywords from the index on disk; the search service is '
                                       'not answering (3 files indexed in 1 folder; qx set aside: it stopped the '
                                       'indexer twice):'), text
    finally:
        os.environ['CODEINDEX_CACHE'] = saved['CODEINDEX_CACHE']
    print('CODESERVICE OK')
except BaseException:
    os.dup2(STDERR, 2)          # what failed is said, not lost with TMP
    raise
finally:
    for ix in indexers:
        ix.stop()
    # every service the tests started: each cache's asked to stop, then any still running ended; those the tabs'
    # servers started, by the pid their lock's file names
    for cache in ('svc1', 'svc2', 'svc3', 'svc4', 'svc6'):
        call(os.path.join(TMP, cache, 'service.sock'), {'op': 'stop'}, timeout=2.0)
    for cache in ('hung', 'mcp1', 'mcp2', 'mcp3', 'down'):
        stop_service(os.path.join(TMP, cache))
    for p in started:
        try:
            p.wait(5)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
    shutil.rmtree(TMP, ignore_errors=True)
