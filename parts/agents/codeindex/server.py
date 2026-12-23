#!/usr/bin/env python3
"""codebase_search for Claude Code and Codex, over stdio MCP: a tab's server, which passes each call to the machine's
search service (design: docs/notes/240-search.codebase-indexing.md; the service: note 241, Building it).

usage: server.py [root ...]     the trees to search, each with an index of its own; the current directory if none
       server.py --index [root ...] build or bring the indexes up to date once, and say what is there
       server.py --status [root ...] what the indexes hold, as JSON, for Perch's footer; nothing is built
       server.py --download-only    fetch the embedding model and say whether it loads, for Perch's installer

Plain JSON-RPC, one message a line, answered in turn; the handshake at once. Each tool call is passed to the machine's
search service (service.py) over its local socket. While the service is starting, or when it has not answered within
ASK_TIMEOUT_S, the answer is by keywords from the indexes on disk. The server looks for the service as it starts, and
starts it when none is there, or the one there is of an older version, at most once every START_EVERY_S; an error the
service answers reaches the agent as an error. The two tools and their descriptions are fixed text:
they sit in the cached prefix of every request, so anything that changes (how far the index has got, whether search is
by meaning yet) is said in results, never in descriptions.
"""
import json
import os
import socket
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import indexer  # noqa: E402
import service  # noqa: E402
import scope  # noqa: E402

ASK_TIMEOUT_S = float(os.environ.get('CODEINDEX_ASK_TIMEOUT_S') or 20)   # a call waits this long for the service
START_EVERY_S = 30          # a tab's server starts the service at most this often
SUPPORTED = hasattr(socket, 'AF_UNIX') and os.name != 'nt'   # the service needs a local socket; Windows has no search
WINDOWS = 'Codebase search does not run on Windows.'
SERVICE = os.path.join(HERE, 'service.py')
# the paths the service reads from its environment (~ through HOME): one named from a tab's folder is made absolute for
# it, as it runs in the root folder
PATHS = ('CODEINDEX_CACHE', 'CODEINDEX_MODELS', 'CODEINDEX_PYTHON', 'CODEINDEX_MARKER', 'XDG_CACHE_HOME', 'HOME')
MEANWHILE = {'starting': 'the search service is starting', 'slow': 'the search service is not answering'}
OTHERS = 'Other repositories were not searched: they wait for the search service.'

SEARCH = {
    'name': 'codebase_search',
    'description': (
        'Search your repositories by meaning. Use it when you do not know the names of the files, functions or settings '
        'involved: describe what the code or document does, in plain words. It returns the files whose sections match '
        'best, most relevant first, with the matching line range: the repository you are in first, then the best of '
        'your other repositories, each with its name. Read the first file; read another only if the first does not '
        'answer the question. When you know an exact name, use grep instead.'),
    'inputSchema': {'type': 'object', 'properties': {
        'query': {'type': 'string', 'description': 'What you are looking for, in plain words'},
        'repo': {'type': 'string', 'description': 'Search one repository only, by its name (codebase_status lists them). Default: the repository you are in, then the best of the others'},
        'top_k': {'type': 'integer', 'description': 'How many files to return (default 5 in a repository, 8 outside one)', 'minimum': 1, 'maximum': 20}},
        'required': ['query']},
    'annotations': {'readOnlyHint': True},
}
STATUS = {
    'name': 'codebase_status',
    'description': 'How far the codebase_search index has got: your repository and every other one, whether keywords are ready, how much of search by meaning is made, and what is left out.',
    'inputSchema': {'type': 'object', 'properties': {}},
    'annotations': {'readOnlyHint': True},
}
INSTRUCTIONS = ('codebase_search finds files in your repositories by meaning, the one you are in first. Use it first '
                'when a question describes what something does without naming its files or identifiers; use grep for '
                'exact names.')


def here():
    """Where this tab works, as Agentic Works says ($CODEINDEX_HERE, an absolute folder); None outside it."""
    h = os.environ.get('CODEINDEX_HERE')
    return h if h and os.path.isabs(h) else None


def ask(req, timeout=ASK_TIMEOUT_S):
    """One request to the machine's search service, over its socket, and its answer: (the answer, 'ok'); (None,
    'down') when none is there to ask (no socket, none listening on it, or one that went before it answered); (None,
    'slow') when no answer it can read has come within `timeout` seconds."""
    until = time.monotonic() + timeout
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(timeout)
            try:
                s.connect(os.path.join(indexer.base_dir(create=False), 'service.sock'))
            except BlockingIOError:
                return None, 'slow'             # one is there, its queue of connections full: it is not taking them
            s.sendall((json.dumps(req) + '\n').encode())
            got = b''
            while not got.endswith(b'\n'):
                left = until - time.monotonic()
                if left <= 0:
                    return None, 'slow'
                s.settimeout(left)
                chunk = s.recv(65536)
                if not chunk:
                    return None, 'down'
                got += chunk
    except socket.timeout:
        return None, 'slow'
    except OSError:
        return None, 'down'
    try:
        answer = json.loads(got)
    except ValueError:
        return None, 'slow'
    return (answer, 'ok') if isinstance(answer, dict) else (None, 'slow')


_starting = threading.Lock()
_started = None             # when this process last started the service (time.monotonic())


def start_service():
    """service.py on this Python, this environment passed on (its PATHS absolute), its output to /dev/null (once it
    holds its lock, the service keeps its own log), in the root folder (a process of the whole machine holds no
    project's folder open) and a session of its own: it outlives this server, which never waits on it (a thread reaps
    it once it ends). At most once every START_EVERY_S in a process: whether one was started."""
    global _started
    with _starting:
        now = time.monotonic()
        if _started is not None and now - _started < START_EVERY_S:
            return False
        _started = now
        try:
            env = {k: os.path.join(os.getcwd(), v) if k in PATHS and v and not os.path.isabs(v) else v
                   for k, v in os.environ.items()}
            p = subprocess.Popen([sys.executable, SERVICE], cwd='/', env=env, stdin=subprocess.DEVNULL,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError:
            return False
    threading.Thread(target=p.wait, name='reaper', daemon=True).start()
    return True


def _on_disk(root):
    """A copy's Index from its files, without an embedder (by keywords), once it counts as indexed; else None.
    Nothing is made."""
    return indexer.open_index(root) if indexer.indexed(root) else None


def _state():
    """The indexer's state as the answers from disk know it: the copies it set aside, from progress.json (they stay so
    until a new version); nothing of its queue, its job or a pause, which only a running service keeps true."""
    return {'job': None, 'paused': None, 'queue': [], 'failed': sorted(_progress(indexer.base_dir(create=False))[1])}


def fallback(roots, query, k, folder, why, others=False):
    """codebase_search's answer while the service is starting or not answering (`why`, 'starting' or 'slow'): by
    keywords from the indexes on disk, a copy only once it counts as indexed, merged by rank, a copy at a time (BM25
    scores do not compare across copies), the copies set aside said to be so, in the service's words. Nothing is
    checked or brought up to date. With `others`, a last line says the other repositories were not searched: after the
    answer, whatever it is, so the count of files indexed stays with the copy that was, and an answer that searched
    nothing (a copy being built, set aside, or off) says it too."""
    said = service.search_text(roots, query, k, folder, _on_disk, lambda live: _state(),
                               f'by keywords from the index on disk; {MEANWHILE[why]}')
    return said + '\n' + OTHERS if others else said


def fallback_status(roots, why):
    """codebase_status's answer while the service is starting or not answering (`why`): what the indexes on disk hold,
    and the copies set aside, in the service's words, and that search is by keywords from them meanwhile."""
    return service.status_text(roots, _on_disk, _state(),
                               f' Search is by keywords from the indexes on disk while {MEANWHILE[why]}.')


def text(t, error=False):
    return {'content': [{'type': 'text', 'text': t}], **({'isError': True} if error else {})}


def _asked(req, meanwhile):
    """The service's answer to a request, and whether it is an error (a call that failed in the service, or a request
    it refused). When none is there, it is started, and `meanwhile('starting')` answers; when it gives no answer in
    time, or none that can be read, `meanwhile('slow')`, and none is started: one is there."""
    answer, how = ask(req)
    if how == 'ok' and isinstance(answer.get('text'), str):
        return answer['text'], answer.get('error') is True
    if how == 'ok' and answer.get('error'):
        return f"codebase_search failed: {answer['error']}", True
    if how == 'down':
        start_service()
        return meanwhile('starting'), False
    return meanwhile('slow'), False


def _call(p, roots):
    """A tool's answer: the service's, else from the indexes on disk. With `here` (inside Agentic Works) the requests
    say where the tab works, and the answer from disk is the tab's own copy only."""
    a, name = p.get('arguments') or {}, p.get('name')
    if name not in ('codebase_search', 'codebase_status'):
        return text('No such tool: ' + str(name), True)
    if not SUPPORTED:
        return text(WINDOWS)
    h = here()
    own = [scope.top_of(h) or h] if h else roots
    if name == 'codebase_status':
        req = {'op': 'status', 'roots': roots, **({'here': h} if h else {})}
        return text(*_asked(req, lambda why: fallback_status(own, why)))
    query = str(a.get('query', '')).strip()
    if not query:
        return text('codebase_search needs a query.', True)
    k = max(1, min(20, int(a['top_k']))) if a.get('top_k') else None
    if h:
        repo = str(a.get('repo') or '').strip() or None
        return text(*_asked({'op': 'search', 'here': h, 'roots': roots, 'query': query, 'k': k, 'repo': repo},
                            lambda why: fallback(own, query, k, None, why, True)))
    folder = str(a.get('folder') or a.get('repo') or '').strip() or None
    return text(*_asked({'op': 'search', 'roots': roots, 'query': query, 'k': k, 'folder': folder},
                        lambda why: fallback(roots, query, k, folder, why)))


def handle(m, roots):
    """The reply to one JSON-RPC message, or None for a notification (no id): the handshake and the tool list at once,
    a tool's call through the service."""
    if not isinstance(m, dict) or m.get('id') is None:
        return None                                # notifications: initialized, cancelled
    method, id_ = m.get('method'), m['id']
    try:
        if method == 'initialize':
            result = {'protocolVersion': (m.get('params') or {}).get('protocolVersion', '2025-06-18'),
                      'capabilities': {'tools': {}}, 'serverInfo': {'name': 'codebase', 'version': '1'},
                      'instructions': INSTRUCTIONS}
        elif method == 'tools/list':
            result = {'tools': [SEARCH, STATUS]}
        elif method == 'tools/call':
            result = _call(m.get('params') or {}, roots)
        elif method == 'ping':
            result = {}
        else:
            return {'jsonrpc': '2.0', 'id': id_,
                    'error': {'code': -32601, 'message': 'method not found: ' + str(method)}}
    except Exception as e:                         # a failed call is an answer, not a dead server
        result = text(f'codebase_search failed: {e}', True)
    return {'jsonrpc': '2.0', 'id': id_, 'result': result}


def _look():
    """As the server starts: the service looked for, and started when none is there, so that it is up by the first
    search; and when the one there is of an older version, so that the newer wins (the one started stops it,
    service.py). One of the same or a newer version is left be."""
    answer, how = ask({'op': 'ping'})
    if how == 'down' or (how == 'ok' and service.newer(service.own_version(), str(answer.get('version', '0')))):
        start_service()


def serve(roots):
    """Messages from stdin, a line each, answered in turn on stdout. The service is looked for beside them, on a
    thread of its own: a message is never held up by it."""
    if SUPPORTED:
        threading.Thread(target=_look, name='look', daemon=True).start()
    for line in sys.stdin.buffer:
        try:
            m = json.loads(line.decode('utf-8', 'replace'))
        except ValueError:
            continue
        r = handle(m, roots)
        if r is not None:
            sys.stdout.write(json.dumps(r) + '\n')
            sys.stdout.flush()


def _held(path):
    """Whether another process holds the lock at this path; one whose file is not there is held by none, and none is
    made."""
    if not os.path.exists(path):
        return False
    lock = indexer.Lock(path)
    if lock.acquire():
        lock.release()
        return False
    return True


def _progress(base):
    """What the indexer's progress.json says: its queue (the copies' real paths, in the order it runs them), the copies
    set aside, and the queue paused and why; nothing when there is none, or it cannot be read."""
    try:
        with open(os.path.join(base, 'progress.json'), encoding='utf-8') as f:
            p = json.load(f)
    except (OSError, ValueError):
        p = None
    p = p if isinstance(p, dict) else {}
    queue, failed, paused = p.get('queue'), p.get('failed'), p.get('paused')
    return ([j.get('root') for j in queue if isinstance(j, dict)] if isinstance(queue, list) else [],
            {r for r in failed if isinstance(r, str)} if isinstance(failed, list) else set(),
            paused if isinstance(paused, str) else None)


def status_json(roots):
    """What the indexes of these trees hold, from their files alone, for the panel Perch's footer opens and reads again
    every few seconds while open: per folder the counts, whether the indexer is indexing or embedding it now (its lock
    held), its place in the indexer's queue, whether it is set aside, and the queue paused and why (progress.json); at
    the top, whether the service runs (its lock held), and whether search by meaning is installed on this Python, by
    its packages being there (no import: an import of fastembed takes a second, too much for a poll). Nothing is built
    or brought up to date here."""
    import importlib.util
    base = indexer.base_dir(create=False)
    queue, failed, paused = _progress(base)
    roots = [os.path.abspath(r) for r in roots]
    names = [os.path.basename(r.rstrip(os.sep)) or r for r in roots]
    out = {'meaning': all(importlib.util.find_spec(m) is not None for m in ('fastembed', 'numpy')),
           'service': _held(os.path.join(base, 'service.lock')), 'folders': []}
    for root, name in zip(roots, names):
        real, d, ignore = os.path.realpath(root), indexer.cache_dir(root, create=False), indexer.Ignore(root)
        e = {'name': root if names.count(name) > 1 else name, 'root': root, 'off': ignore.off,
             'built': indexer.indexed(root), 'files': 0, 'sections': 0, 'vectors': 0,
             'updated': None, 'updating': False, 'embedding': False, 'ignore': ignore.patterns,
             'queued': queue.index(real) + 1 if real in queue else None, 'failed': real in failed, 'paused': paused}
        if os.path.exists(os.path.join(d, 'keywords.db')):
            e.update(indexer.counts(root) or {})        # read only: what one not indexed (built false) holds too
            e['updating'] = _held(os.path.join(d, 'update.lock'))
            e['embedding'] = _held(os.path.join(d, 'embed.lock'))
        out['folders'].append(e)
    return out


def download_only():
    """Fetch the embedding model and check it loads: one JSON line, {"ready": true} or {"ready": false, "error": ...}."""
    try:
        e = indexer.Embedder()
        if not e.available():
            raise RuntimeError('fastembed is not installed in this Python')
        e.query('hello')
        print(json.dumps({'ready': True, 'model': e.model_name}), flush=True)
        return 0
    except Exception as err:
        print(json.dumps({'ready': False, 'error': str(err)}), flush=True)
        return 1


USAGE = """usage: server.py [root ...]       serve codebase_search over stdio MCP for these trees, an index each (default: the current directory)
       server.py --index [root ...]  build or bring the indexes up to date once, and say what is there
       server.py --status [root ...] what the indexes hold, as JSON; nothing is built
       server.py --download-only  fetch the embedding model and say whether it loads

Outside Perch:  claude mcp add -s user codebase -- python3 /path/to/perch/codeindex/server.py
                and allow the tools in ~/.claude/settings.json:
                {"permissions": {"allow": ["mcp__codebase__codebase_search", "mcp__codebase__codebase_status"]}}
                codex mcp add codebase -- python3 /path/to/perch/codeindex/server.py
Search by meaning needs fastembed in that Python (codeindex/requirements.txt)."""


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    if '-h' in args or '--help' in args:
        print(USAGE)
        return 0
    if '--download-only' in args:
        return download_only()
    roots = [os.path.abspath(a) for a in args if not a.startswith('-')] or [here() or os.getcwd()]
    if '--index' in args:
        print(json.dumps([indexer.main(r) for r in roots] if len(roots) > 1 else indexer.main(roots[0]), indent=1))
        return 0
    if '--status' in args:
        print(json.dumps(status_json(roots)))
        return 0
    serve(roots)
    return 0


if __name__ == '__main__':
    sys.exit(main())
