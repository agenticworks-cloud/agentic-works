"""Codebase search (codeindex/scope.py): the per-workspace / per-copy switches. The same fixture as
searchSwitches.test.js: both languages must agree."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'codeindex'))
sys.path.insert(0, HERE)

TMP = tempfile.mkdtemp(prefix='perch-codescope-')
os.environ['CODEINDEX_SWITCHES'] = os.path.join(TMP, 'switches.json')   # never the developer's own file
import scope  # noqa: E402
from codeindex_util import repo, git, write  # noqa: E402

try:
    with open(os.path.join(HERE, 'fixtures', 'search-switches.json')) as f:
        cases = json.load(f)['cases']
    for c in cases:
        store = {'workspaces': c['store'].get('workspaces', {}), 'copies': c['store'].get('copies', {})}
        got = scope.switch_of(c['path'], c['kind'], c['main'], c['holders'], store)
        assert got == (c['want']['value'], c['want']['from'], c['want']['place']), (c['name'], got)
    p = scope.switches_path()
    assert p == os.path.join(TMP, 'switches.json') and scope.read_switches() == {'workspaces': {}, 'copies': {}}
    for bad in ('{', '[]', '{"workspaces": {"/a": "no"}}', '{"copies": []}'):
        with open(p, 'w') as f:
            f.write(bad)
        assert scope.read_switches() is None, bad
    with open(p, 'w') as f:
        f.write('{"copies": {"/a": false}, "other": 1}')
    assert scope.read_switches() == {'workspaces': {}, 'copies': {'/a': False}}
    os.environ['CODEINDEX_TEMP_DIRS'] = os.path.join(TMP, 'tmp')
    os.makedirs(os.path.join(TMP, 'tmp'))
    W = os.path.join(TMP, 'W'); a, b = repo(W, 'a'), repo(W, 'b'); repo(W, '.hidden'); os.makedirs(os.path.join(W, 'notes'))
    git(b, 'worktree', 'add', '-q', os.path.join(W, 'b-wt')); git(b, 'worktree', 'add', '-q', os.path.join(TMP, 'tmp', 'b-t'))
    S = os.path.join(TMP, 'S'); c = repo(S, 'c'); repo(os.path.join(S, 'deep'), 'd'); write(S, 'loose.md', '# loose\n')
    got = scope.find_copies([W], [os.path.join(a, 'src'), S])
    R = os.path.realpath
    assert got == sorted([
        scope.Copy(R(S), 'folder', None, False), scope.Copy(R(c), 'checkout', None, False),
        scope.Copy(R(a), 'checkout', None, False), scope.Copy(R(b), 'checkout', None, False),
        scope.Copy(R(os.path.join(W, 'b-wt')), 'worktree', R(b), False),
        scope.Copy(R(os.path.join(TMP, 'tmp', 'b-t')), 'worktree', R(b), True)]), got
    assert [x.path for x in scope.find_copies([W], [W])].count(R(a)) == 1
    only = scope.find_copies([], [os.path.join(W, 'b-wt')])
    assert scope.Copy(R(b), 'checkout', None, False) in only and \
        scope.Copy(R(os.path.join(W, 'b-wt')), 'worktree', R(b), False) in only, only
    assert len([x for x in only if x.path == R(b)]) == 1
    H = os.path.join(TMP, 'H'); h = repo(H, 'h')
    assert [(x.path, x.kind) for x in scope.find_copies([], [H], home=H)] == [(R(h), 'checkout')]
    assert scope.find_copies([os.path.join(TMP, 'nope')], [os.path.join(TMP, 'nope2')]) == []
    git(a, 'remote', 'add', 'origin', 'git@github.com:Owner/Repo.git')
    git(b, 'remote', 'add', 'origin', 'https://github.com/owner/repo/')
    assert scope.identity(a) == scope.identity(b) == ('github.com/owner/repo', 'repo')
    assert scope.identity(os.path.join(W, 'b-wt')) == ('github.com/owner/repo', 'repo'), 'a worktree shares it'
    git(a, 'remote', 'set-url', 'origin', 'ssh://git@GitHub.com:22/Owner/Other.git/')
    os.utime(os.path.join(a, '.git', 'config'), (1, 1))      # the config's mtime moved: read again
    assert scope.identity(a) == ('github.com/owner/other', 'other')
    assert scope.identity(c) == (R(os.path.join(c, '.git')), 'c')
    assert scope.identity(os.path.join(W, 'b-wt')) == scope.identity(b)
    assert scope.recency(a) > 0 and scope.recency(S) == 0
    hold = open(os.path.join(a, '.git', 'logs', 'HEAD')).read().splitlines()[-1].split('>')[-1].split()[0]
    assert scope.recency(a) == int(hold)
    with open(os.path.join(a, '.git', 'logs', 'HEAD'), 'a') as f:      # a subject holding '>' must not hide the time
        f.write('0' * 40 + ' ' + '1' * 40 + ' T <t@x> 1700000123 +0000\tcommit: handle a > b\n')
    assert scope.recency(a) == 1700000123, scope.recency(a)
    real_run = subprocess.run; subprocess.run = None      # any git run fails the test
    try:
        assert scope.git_dir(os.path.join(W, 'b-wt')) == R(os.path.join(b, '.git', 'worktrees', 'b-wt'))
        assert scope.git_dir(os.path.join(a, 'src')) == R(os.path.join(a, '.git')) and scope.git_dir(S) is None
        assert scope.main_of(os.path.join(W, 'b-wt')) == R(b) and scope.main_of(b) is None
        assert scope.worktrees(b) == sorted([R(os.path.join(W, 'b-wt')), R(os.path.join(TMP, 'tmp', 'b-t'))])
    finally:
        subprocess.run = real_run
    # ---- the World, from window files' contents
    st = {'workspaces': {}, 'copies': {}}
    win = [{'pid': 1, 'threads': 3, 'folders': [S], 'workspaces': [W]}, {'pid': 1, 'folders': [os.path.join(c, 'x')]}]
    wd = scope.World.make(win, st, {}, 1000, 600)
    tw = R(os.path.join(TMP, 'tmp', 'b-t'))
    assert wd.holders == sorted([R(S), R(W)]) and wd.threads == 3 and not wd.broken
    assert tw in wd.copies and tw not in wd.roots and wd.copies[tw].temp
    assert R(a) in wd.roots and wd.off == [] and wd.copies[R(a)].source == 'workspace' and wd.copies[R(c)].place == R(S)
    wd = scope.World.make(win, st, {tw: 900}, 1000, 600)
    assert tw in wd.roots, 'searched within idle: in'
    st2 = {'workspaces': {R(W): False}, 'copies': {R(b): True}}
    wd = scope.World.make(win, st2, {tw: 900}, 1000, 600)
    assert R(a) in wd.off and R(a) not in wd.roots and R(b) in wd.roots and R(c) in wd.roots, wd.roots
    assert wd.copies[R(a)].source == 'workspace' and wd.copies[tw].source == 'main' and tw in wd.roots
    wd = scope.World.make(win, None, {}, 1000, 600)
    assert wd.broken and wd.off == [] and R(a) in wd.roots and wd.copies[R(a)].on and wd.copies[R(a)].place is None
    assert wd.own(os.path.join(a, 'src')).path == R(a) and wd.own(TMP) is None
    r = wd.repos()
    assert [e.path for e in r[R(S)]] == [R(S)] and {e.path for e in r['github.com/owner/repo']} >= {R(b), R(os.path.join(W, 'b-wt'))}
    new = os.path.join(W, 'b-new'); git(b, 'worktree', 'add', '-q', new)
    before = dict(wd.copies)
    assert R(new) not in wd.copies
    got = wd.own(os.path.join(new, 'src'))
    assert got.path == R(new) and got.main == R(b) and got.kind == 'worktree'
    assert R(new) not in wd.copies and len(wd.copies) == len(before) and wd.copies == before, 'own() leaves the shared world alone'
    assert scope.branch(b) in ('master', 'main')
    git(b, 'worktree', 'add', '-q', '-b', 'feat', os.path.join(W, 'b-feat'))
    assert scope.branch(os.path.join(W, 'b-feat')) == 'feat'
    sha = subprocess.run(['git', '-C', b, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
    git(b, 'checkout', '-q', '--detach')
    assert scope.branch(b) == sha[:12] and scope.branch(S) == ''
    print('codescope_test: ok')
finally:
    shutil.rmtree(TMP, ignore_errors=True)
