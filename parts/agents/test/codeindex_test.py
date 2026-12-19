"""Codebase search (codeindex/): the indexer, against throwaway git repositories. No model is loaded: the vector path
runs on a fake embedder. The tabs' servers are tested with the service, in codeservice_test.py."""
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'codeindex'))
import indexer  # noqa: E402
from codeindex_util import Fake, commit, many, repo, write  # noqa: E402

TMP = tempfile.mkdtemp(prefix='perch-codeindex-')
os.environ['CODEINDEX_CACHE'] = os.path.join(TMP, 'cache')       # never the developer's own ~/.cache
os.environ['CODEINDEX_MODELS'] = os.path.join(TMP, 'models')


try:
    # ---- sections and words
    names = [c[0] for c in indexer.chunks('a.py', 'import os\n\n\ndef one():\n    return 1\n\n\nclass Two:\n    pass\n')]
    assert names == ['one', 'Two', '(module)'], names
    md = list(indexer.chunks('n.md', '# Title\n\nx\n\n## Part\n\ny\n'))
    assert [(c[0], c[1], c[2]) for c in md] == [('Title', 1, 4), ('Part', 5, 7)], md
    win = list(indexer.chunks('a.txt', '\n'.join(str(i) for i in range(130))))
    assert [(c[1], c[2]) for c in win] == [(1, 60), (51, 110), (101, 130)], win
    assert [c[0] for c in indexer.chunks('bad.py', 'def (:\n')] == [''], 'a file Python cannot parse goes by windows'
    assert indexer.words('gatewaySetup gateway_setup HTTPServer v2') == 'gateway setup gateway setup http server v 2'
    assert indexer.terms('Where is the gateway_setup defined?') == ['gateway', 'setup', 'defined']

    # ---- what is left out
    root = repo(TMP, 'one')
    ig = indexer.Ignore(root)
    assert not ig.off and ig.patterns == []
    assert ig.skip('package-lock.json') and ig.skip('logo.png') and ig.skip('node_modules/x/index.js') and ig.skip('.venv-a/lib/x.py')
    assert not ig.skip('src/gateway.py')
    for s in ('.env', 'deploy/.env.production', 'certs/server.pem', 'keys/signing.key', '.ssh/id_ed25519', 'gcp/credentials.json', '~/.netrc'[2:], 'tokens/azure.pat'):
        assert ig.skip(s), 'a secret, whatever git says: ' + s
    assert not ig.skip('src/env.py') and not ig.skip('docs/keys.md')
    write(root, '.codebaseignore', '# templates are noise\nsecurity_scripts/nuclei/\n*.min.js\n')
    ig = indexer.Ignore(root)
    assert ig.patterns == ['security_scripts/nuclei/', '*.min.js']
    assert ig.skip('security_scripts/nuclei/x.yaml') and ig.skip('web/app.min.js') and not ig.skip('security_scripts/run.py')
    os.remove(os.path.join(root, '.codebaseignore'))
    files = indexer.list_files(root, indexer.Ignore(root))
    assert 'scripts/untracked_tool.sh' in files, 'untracked but not ignored: in'
    assert 'secret.env' not in files and 'package-lock.json' not in files and 'logo.png' not in files, files
    # ---- a folder that is no repository but holds some: its loose files only (no checkout's files, no hidden file)
    home = os.path.join(TMP, 'home')
    inner = repo(TMP, 'home/inner')
    write(home, 'notes.txt', 'plain notes\n')
    write(home, '.bash_history', 'export TOKEN=abc\n')
    write(home, '.cache/x.txt', 'cached\n')
    write(home, 'plain/sub/.hidden', 'x\n')
    write(home, 'plain/sub/readme.md', 'readme\n')
    write(home, 'plain/deep/r/x.md', 'x\n'); indexer.subprocess.run(['git', '-C', os.path.join(home, 'plain/deep/r'), 'init', '-q'], check=True)
    got = indexer.list_files(home, indexer.Ignore(home))
    assert got == ['notes.txt', 'plain/sub/readme.md'], got
    # a repository linked into the folder is a checkout too: pruned; a link back up the tree is pruned
    elsewhere = repo(TMP, 'elsewhere')
    os.symlink(elsewhere, os.path.join(home, 'linked'))
    os.symlink(home, os.path.join(home, 'plain', 'loop'))
    got = indexer.list_files(home, indexer.Ignore(home))
    assert got == ['notes.txt', 'plain/sub/readme.md'], got

    # a folder that is no repository gives its loose files only; home gives none
    F = tempfile.mkdtemp(); repo(F, 'r'); write(F, 'x.md', '# x\n'); write(os.path.join(F, 'sub'), 'y.md', '# y\n')
    assert indexer.list_files(F, indexer.Ignore(F)) == ['sub/y.md', 'x.md']
    old = os.environ.get('HOME'); os.environ['HOME'] = F
    try:
        assert indexer.list_files(F, indexer.Ignore(F)) == []
    finally:
        os.environ['HOME'] = old
    cap = indexer.MAX_FILES; indexer.MAX_FILES = 3
    try:
        big = repo(tempfile.mkdtemp(), 'big'); [write(big, f'f{i}.md', '# f\n') for i in range(5)]; commit(big, 'five')
        loose = tempfile.mkdtemp(); [write(loose, f'f{i}.md', '# f\n') for i in range(5)]
        assert len([p for p in indexer.list_files(big, indexer.Ignore(big)) if p.startswith('f')]) == 5, 'no cap in a checkout'
        assert len(indexer.list_files(loose, indexer.Ignore(loose))) == 3, 'the cap stays for a walk'
    finally:
        indexer.MAX_FILES = cap
    # ---- building, and bringing up to date
    ix = indexer.Index(root)
    assert ix.dir.startswith(os.environ['CODEINDEX_CACHE']) and oct(os.stat(ix.dir).st_mode & 0o777) == '0o700', 'private, outside the tree'
    first = ix.update()
    assert first == {'files': 5, 'changed': 5, 'removed': 0}, first        # .gitignore, gateway.py, the note, README, the script
    assert ix.update() == {'files': 5, 'changed': 0, 'removed': 0}, 'nothing changed: nothing read again'
    assert ix.counts()['files'] == 5
    write(root, 'src/gateway.py', 'def gatewaySetup(url):\n    """Point the client at the gateway, and log it."""\n    return url\n')
    os.remove(os.path.join(root, 'scripts/untracked_tool.sh'))
    assert ix.update() == {'files': 4, 'changed': 1, 'removed': 1}
    g0 = ix.generation()
    os.utime(os.path.join(root, 'README.md'))                               # touched, not changed
    assert ix.update()['changed'] == 0 and ix.generation() == g0, 'same content: no new generation'

    # ---- the store: a keyword index per copy, one vector store per machine (note 206, Building it)
    assert ix.path == os.path.join(ix.dir, 'keywords.db') and indexer.base_dir() == os.environ['CODEINDEX_CACHE']
    assert ix.store == indexer.store_path() == os.path.join(os.environ['CODEINDEX_CACHE'], 'vectors.db')
    if os.name == 'posix':                               # as an older version made it, on the way to a tree's folder
        os.chmod(indexer.base_dir(), 0o755)
        assert oct(os.stat(indexer.base_dir()).st_mode & 0o777) == '0o700', 'the store is in it: private again'
    if indexer.CONTENTLESS:
        db = sqlite3.connect(ix.path)
        assert db.execute('SELECT body FROM fts').fetchone() == (None,), 'the text stays in the files'
        db.close()
    # older SQLite (before 3.43) keeps the sections' text in the keyword index, as before; an index keeps the form it
    # was made in, whichever SQLite opens it later
    contentless, indexer.CONTENTLESS = indexer.CONTENTLESS, False
    try:
        kept = os.path.join(TMP, 'kept')
        write(kept, 'heron.md', '# Heron\n\nThe heron waits.\n')
        indexer.Index(kept).update()
    finally:
        indexer.CONTENTLESS = contentless
    ik = indexer.Index(kept)
    assert [h['path'] for h in ik.keywords('heron')] == ['heron.md']
    db = sqlite3.connect(ik.path)
    assert db.execute('SELECT body FROM fts').fetchone()[0].startswith('# Heron\n\nThe heron waits.'), 'its text kept'
    db.close()
    # tabs started together, each opening a tree's new keyword index and a new store at the same moment: SQLite says
    # busy at once, not after a wait, to those that find another switching the new file to WAL
    together, at = os.path.join(TMP, 'together'), time.time() + 1.0
    write(together, 'a.md', '# A\n\nalpha\n')
    code = 'import sys, time; sys.path.insert(0, %r); import indexer\nwhile time.time() < %r: pass\nindexer.Index(%r, store=%r)' % (
        os.path.join(HERE, '..', 'codeindex'), at, together, os.path.join(TMP, 'together-vectors.db'))
    ps = [subprocess.Popen([sys.executable, '-c', code], stderr=subprocess.PIPE, text=True) for _ in range(6)]
    assert [p.wait(timeout=30) for p in ps] == [0] * 6, 'each opens it: ' + ''.join(p.stderr.read()[-200:] for p in ps)

    # ---- keywords
    hits = ix.keywords('gateway setup', 3)
    assert hits[0]['path'] == 'src/gateway.py' and hits[0]['name'] == 'gatewaySetup', hits
    hits = ix.keywords('which deployment answered, from the response header', 3)
    assert hits[0]['path'] == 'docs/notes/101-relay.md' and hits[0]['name'] == 'How a response model is read', hits
    assert ix.keywords('the of and', 3) == [], 'nothing but stop words: nothing'
    assert ix.search('gateway setup')[0] == 'keywords', 'no embedder: keywords'

    # ---- one updater at a time
    a, b = indexer.Lock(os.path.join(ix.dir, 'update.lock')), indexer.Lock(os.path.join(ix.dir, 'update.lock'))
    assert a.acquire() and not b.acquire(), 'a second process does not update at the same time'
    assert ix.update() is None, 'and an update that finds it held leaves it be'
    a.release()
    assert b.acquire()
    b.release()

    # ---- vectors, on a fake embedder: a vector per word, hashed into 64 dimensions
    try:
        import numpy as np
    except ImportError:
        np = None
    if np is not None:
        # stored at 8 bits, with a scale a vector
        q, s = indexer.to_int8(np.array([[0.5, -1.0, 0.25]], np.float32))
        assert q.dtype == np.int8 and q.tolist() == [[64, -127, 32]] and abs(float(s[0]) - 1 / 127) < 1e-7
        ix2 = indexer.Index(root, embedder=Fake())
        n = ix2.embed_missing()
        assert n == ix2.counts()['sections'] and ix2.counts()['vectors'] == n, (n, ix2.counts())
        # what the panel reads, read only, without an Index: the same, its vectors by model
        assert indexer.counts(root, 'fake') == ix2.counts() and indexer.counts(root)['vectors'] == 0, (
            indexer.counts(root, 'fake'), ix2.counts())
        db = sqlite3.connect(ix2.store)
        assert db.execute('SELECT DISTINCT length(vec), rules FROM vectors').fetchall() == [(64, indexer.RULES)]
        db.close()
        assert ix2.embed_missing() == 0, 'every section has its vector'
        mode, hits = ix2.search('relay deployment header')
        assert mode == 'meaning' and hits[0]['path'] == 'docs/notes/101-relay.md', (mode, hits)
        calls = Fake.calls
        write(root, 'docs/notes/101-relay.md', '# 101 — The relay\n\nIntro.\n\n## How a response model is read\n\nThe relay reads the deployment header.\n\n## Cost\n\nPrices per token, and per request.\n')
        ix2.update()
        assert ix2.embed_missing() == 1 and Fake.calls == calls + 1, 'only the section whose text changed is embedded again'
        # another copy of the repository: its own keyword index, the vectors the first one made
        twin = os.path.join(TMP, 'one-copy')
        shutil.copytree(root, twin, symlinks=True)
        ixt = indexer.Index(twin, embedder=Fake())
        ixt.update()
        calls = Fake.calls
        assert ixt.embed_missing() == 0 and Fake.calls == calls, 'a copy finds its vectors made'
        assert ixt.counts()['vectors'] == ixt.counts()['sections']
        # by meaning, then up to two keyword hits from sections still without vectors, marked
        wr = many(TMP, 'walrus', 30)
        iw = indexer.Index(wr, embedder=Fake())
        iw.update()
        iw.embed_missing()
        for i in range(3):
            write(wr, 'walrus%d.md' % i, '# Walrus %d\n\nThe walrus tusk ledger, part %d.\n' % (i, i))
        iw.update()
        mode, hits = iw.search('walrus tusk ledger')
        assert mode == 'meaning' and [h.get('unvectored') for h in hits][-3:] == [None, True, True], hits
        # a copy's vectors in memory: read again at once when it changes; what another copy adds, once a minute
        wr2 = os.path.join(TMP, 'walrus-copy')
        shutil.copytree(wr, wr2, symlinks=True)
        iw2 = indexer.Index(wr2, embedder=Fake())
        iw2.update()
        assert len(iw2._vectors()[2]) == 30
        iw.embed_missing()                                   # the three the two copies share, made by the first
        assert len(iw2._vectors()[2]) == 30, 'not read again at once for another copy'
        reread, indexer.REREAD_S = indexer.REREAD_S, 0       # a minute on
        try:
            assert len(iw2._vectors()[2]) == 33
        finally:
            indexer.REREAD_S = reread
        write(wr2, 'walrus0.md', '# Walrus 0\n\nThe walrus tusk ledger, part zero.\n')
        iw2.update()
        assert len(iw2._vectors()[2]) == 32, 'its own change: at once'
        # a copy's vectors, and its count of them, are read through its own sections, each vector by the store's key.
        # The store holds every copy's vectors, and SQLite, with no statistics to go by, read all of them for each copy:
        # 2.3 s for a copy of 79 sections, 173 s for a search across 97 repositories (2026-12-18). The panel's count too
        cache, os.environ['CODEINDEX_CACHE'] = os.environ['CODEINDEX_CACHE'], os.path.join(TMP, 'crowded')
        try:
            small = many(TMP, 'small', 3)
            ixs = indexer.Index(small, embedder=Fake())
            ixs.update()
            ixs.embed_missing()

            def work():
                """SQLite's steps, in hundreds, to read the copy's count and vectors afresh, and the panel's count."""
                steps, connect = [0], sqlite3.connect

                def counted(*a, **k):
                    db = connect(*a, **k)
                    db.set_progress_handler(lambda: steps.__setitem__(0, steps[0] + 1), 100)
                    return db
                sqlite3.connect = counted
                try:
                    ixs._matrix = ixs._counts = None
                    assert (ixs.counts()['vectors'], len(ixs._vectors()[2]), indexer.counts(small, 'fake')['vectors']) == (3, 3, 3)
                finally:
                    sqlite3.connect = connect
                return steps[0]
            alone = work()
            db = sqlite3.connect(indexer.store_path())
            db.executemany('INSERT INTO vectors VALUES (?,?,?,?,?,?)',
                           [('other%05d' % i, 'fake', bytes(64), 1.0, 0, indexer.RULES) for i in range(20000)])
            db.commit()
            db.close()
            crowded = work()
            # alone, no read takes a hundred steps (SQLite 3.51): 0, and the bound 20, where the old join took 3,600
            assert crowded < 2 * alone + 20, ('the work grew with the vectors other copies keep', alone, crowded)
        finally:
            os.environ['CODEINDEX_CACHE'] = cache
        # today's index of a copy: its vectors move into the store, only those screened under the current rules
        v1 = os.path.join(TMP, 'v1')
        write(v1, 'a.md', '# A\n\nalpha\n')
        old = sqlite3.connect(os.path.join(indexer.cache_dir(v1), 'index.db'))
        old.executescript('CREATE TABLE sections(id INTEGER PRIMARY KEY, path TEXT, name TEXT, start INTEGER, end INTEGER, '
                          'hash TEXT, screened INTEGER); CREATE TABLE vectors(hash TEXT, model TEXT, vec BLOB, '
                          'PRIMARY KEY(hash, model));')
        old.executemany('INSERT INTO sections(path, name, start, end, hash, screened) VALUES (?,?,?,?,?,?)',
                        [('a.md', 'A', 1, 3, 'h-screened', 1), ('b.md', 'B', 1, 3, 'h-older', 0)])
        old.executemany('INSERT INTO vectors VALUES (?,?,?)',
                        [(h, 'fake', np.full(64, 0.125, np.float32).tobytes()) for h in ('h-screened', 'h-older', 'h-orphan')])
        old.commit()
        old.close()
        v1store = os.path.join(TMP, 'v1-vectors.db')

        def taken():
            db = sqlite3.connect(v1store)
            try:
                return db.execute('SELECT hash, model, length(vec), rules FROM vectors').fetchall()
            finally:
                db.close()
        i1 = indexer.Index(v1, store=v1store)              # a new keyword index: its tables, nothing more
        g = i1.generation(schema='v')
        assert taken() == [], 'making an Index takes nothing in: the indexer\'s update does'
        assert i1.update() == {'files': 1, 'changed': 1, 'removed': 0} and taken() == [('h-screened', 'fake', 64, 1)]
        assert i1.generation(schema='v') > g, 'the store\'s generation moves: a copy holding its vectors reads them'

    # ---- credentials (note 201, What is indexed; 2026-12-05: gcloud's token cache, at the root of a folder that is no
    # repository, was indexed, its token kept in the index's text). Each fake one below is built from pieces, so this file
    # holds none whole, and the secret check on what tools print (note 112) never takes it for one.
    MARK = 'zq7xk3w9v2m8p4n6'                                  # in every fake one: looked for in the index's own bytes
    j = ''.join
    TOKEN = j(('ya', '29.c0Afake', MARK, 'q1r5'))              # a Google access token's shape
    CACHE = j(('{"current_context":"gke_acme_zone_ops","access', '_token":"', TOKEN, '","token_expiry":"2026-12-05T10:00:00Z"}\n'))

    # by name: the files a tool keeps its tokens in, wherever they are
    ig = indexer.Ignore(TMP)
    for s in ('gke_gcloud_auth_plugin_cache', 'ops/gke_gcloud_auth_plugin_cache', 'kubeconfig', 'clusters/prod.kubeconfig',
              'k8s/kubeconfig.yaml', 'ops/.kubeconfig', 'gcloud/application_default_credentials.json', '.git-credentials',
              'db/.pgpass', 'azure/accessTokens.json', 'azure/msal_token_cache.json', 'infra/terraform.tfstate',
              'infra/prod.tfstate', 'infra/terraform.tfstate.backup'):
        assert ig.skip(s), 'a credential, by its name: ' + s
    for s in ('src/kubeconfig.py', 'docs/kubeconfig.md', 'auth/token_cache.py', 'design/tokens.json'):
        assert not ig.skip(s), 'not a credential: ' + s
    works = os.path.join(TMP, 'works')                         # a folder that is no repository, as Agentic Works' own is
    write(works, 'CLAUDE.md', '# works\n\nThis folder is yours.\n')
    write(works, 'gke_gcloud_auth_plugin_cache', CACHE)
    assert indexer.list_files(works, indexer.Ignore(works)) == ['CLAUDE.md'], 'the token cache at its root is out'

    # by what it holds: the secret check's named forms, and Google's access tokens
    held = [
        j(('-----BEGIN ', 'RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA', MARK)),
        j(('MIIEpAIBAAKCAQEA', MARK, '\n-----END ', 'PRIVATE KEY-----')),      # a block's end, in the next window
        j(('Authorization: Bearer ', 'ey', 'JhbGciOiJIUzI1NiJ9.', 'ey', 'JzdWIiOiIxMjM0In0.', MARK)),
        j(('gh', 'p_', MARK, MARK, 'abcd')),
        j(('github', '_pat_', MARK, '_', MARK)),
        j(('ANTHROPIC_API_KEY=', 'sk', '-ant-api03-', MARK, 'Ab')),
        j(('OPENAI_KEY=', 'sk', '-proj-', MARK, 'Ab')),                    # by its form alone: KEY names no secret
        j(('aws_access_key_id = ', 'AK', 'IA', MARK.upper())),
        j(('xo', 'xb-', '1234567890-', MARK)),
        j(('maps: ', 'AI', 'za', MARK, MARK, 'abc')),
        TOKEN,
        j(('DATABASE_URL=postgres://app:', 'hunter2', '2@db.internal:5432/app')),
        CACHE,
        j(('refresh_', 'token: "1/', '/0g', MARK, '"')),
        j(('client_', 'secret = ', MARK, 'x9')),
        j(('    POSTGRES_', 'PASSWORD: ', 'Xk9', MARK)),                        # a compose file's, in capitals
    ]
    kept = [
        'Rotate the access token every 90 days.',
        'token = response.json()["access_token"]',
        "password = os.environ['DB_PASSWORD']",
        j(('api_', 'key: <your-api-key-', MARK, '>')),                     # a placeholder
        j(('next_page_', 'token: "', MARK, 'abcd"')),                       # a page of results, not a credential
        j(('"nextPage', 'Token": "', MARK, 'abcd"')),                       # the same, in camelCase
        j(('auth_', 'token: change-me-before-deploying')),                  # long, but no digit: a placeholder's words
        j(('secret', '_key = settings.signing_key_v2')),                    # a dotted name, unquoted: code
        j(('token', ' = build_session_token_v2(user)')),                    # a call
        j(('password', ': hunter22')),                                      # too short to tell
        j(('sk', '-learn-preprocessing-scaler')),                           # words, not a key
        j(('password', ': /run/secrets/db_password_2024')),                 # a path
        j(('api_', 'key = process.env.API_KEY_2024')),                      # an environment read
        'An AWS key starts AKIA, then sixteen letters or digits.',
    ]
    for i, t in enumerate(held):
        assert indexer.credential('x\n' + t + '\ny'), 'held[%d] holds a credential' % i
    for i, t in enumerate(kept):
        assert not indexer.credential(t), 'kept[%d] holds none' % i

    # a section with one in it is not indexed; the rest of its file is
    deploy = os.path.join(TMP, 'deploy')
    write(deploy, 'notes.md', '# Deploying\n\nThe quokka pipeline ships on Fridays.\n\n## Service account\n\nThe wombat account signs in with:\n' + CACHE)
    ixd = indexer.Index(deploy)
    ixd.update()
    assert [h['path'] for h in ixd.keywords('quokka pipeline')] == ['notes.md'], 'the rest of the file is kept'
    assert ixd.keywords('wombat account') == [], 'the section that holds a credential is not'

    # an index an older version filled, before these rules: its next update drops what now counts as a credential, by name
    # or by what it holds, with the vectors made of it, and leaves no copy of it in the index's files
    older = (indexer.SECRET_NAMES, indexer.RULES, indexer.credential)

    def as_older(step, unknown=('gke_gcloud_auth_plugin_cache', 'kubeconfig')):    # the names it does not know
        indexer.SECRET_NAMES, indexer.RULES = older[0] - set(unknown), 0
        indexer.credential = lambda text: False
        try:
            return step()
        finally:
            indexer.SECRET_NAMES, indexer.RULES, indexer.credential = older
    write(works, 'cache/session.json', CACHE)                              # one by what it holds alone
    write(works, 'kubeconfig', j(('users:\n- name: ops\n  user:\n    client-key-data: LS0tLS1', MARK, 'Cg==\n')))   # by its name alone
    ixw = indexer.Index(works, embedder=Fake() if np is not None else None, store=os.path.join(TMP, 'works-vectors.db'))
    path = ixw.path

    def held_bytes():      # the token's characters, anywhere in the index's own files
        return MARK.encode() in b''.join(open(path + f, 'rb').read() for f in ('', '-wal') if os.path.exists(path + f))

    def ask(sql, db_path=path):
        db = sqlite3.connect(db_path)
        try:
            return db.execute(sql).fetchone()
        finally:
            db.close()

    def vectors():         # in this index's store, whichever copy's they are
        return ask('SELECT COUNT(*) FROM vectors', ixw.store)[0]

    def pending():         # a wipe of the index's files still to do
        return ask("SELECT COUNT(*) FROM meta WHERE key='wipe'")[0] == 1

    def found():
        return sorted(h['path'] for h in ixw.keywords('current context token expiry'))
    write(works, 'gke_gcloud_auth_plugin_cache', CACHE.replace('q1r5', 'q0'))   # the cache an hour before, and then
    as_older(lambda: (ixw.update(), ixw.embed_missing()))                       # with its token refreshed: an older
    write(works, 'gke_gcloud_auth_plugin_cache', CACHE)                         # version made a vector of each
    as_older(lambda: (ixw.update(), ixw.embed_missing()))
    assert held_bytes() and found() == ['cache/session.json', 'gke_gcloud_auth_plugin_cache'], 'an older version kept them'
    assert np is None or vectors() == 5
    ixw.update()
    assert np is None or vectors() == 2, 'what held a token: its vectors at once; the older text, no section confirms'
    assert np is None or (indexer.finish_rescreen(ixw.store), vectors()) == (1, 1), 'every copy checked: it goes too'
    assert found() == [] and not held_bytes() and not pending(), 'no copy of the token is left in the index'
    assert np is None or vectors() == 1, 'nor a vector made of it, before its token was refreshed or since'
    assert [h['path'] for h in ixw.keywords('folder yours')] == ['CLAUDE.md'], 'the rest stays'

    # an older version still running elsewhere puts one back (here one at a time: the cache once its token is refreshed,
    # then the kubeconfig): this version's embedder makes no vector of it, and its next update drops it again, by what it
    # holds or by its name alone, and wipes
    write(works, 'cache/session.json', CACHE.replace('q1r5', 'q1r5s7'))
    for unknown, put in (((), 'cache/session.json'), (('kubeconfig',), 'kubeconfig')):
        as_older(ixw.update, unknown)
        assert ask("SELECT COUNT(*) FROM sections WHERE path='%s'" % put)[0] == 1 and held_bytes(), 'put back: ' + put
        ixw.embed_missing()
        assert np is None or vectors() == 1, 'no vector of a credential: ' + put
        ixw.update()
        assert found() == [] and not held_bytes(), 'dropped again, and wiped: ' + put

    # a wipe cut short, as another process is reading the index at that moment (or this one ends before it is done), is
    # finished by the next update, in any process
    as_older(ixw.update)
    other = sqlite3.connect(path)                              # another tab's server, reading
    other.execute('BEGIN')
    other.execute('SELECT COUNT(*) FROM files').fetchone()
    wait, indexer.WIPE_WAIT_MS = indexer.WIPE_WAIT_MS, 50
    try:
        ixw.update()
    finally:
        indexer.WIPE_WAIT_MS = wait
    assert found() == [] and held_bytes() and pending(), 'dropped, not yet wiped'
    other.rollback()                                           # done reading, and still open
    assert indexer.Index(works).update() == {'files': 2, 'changed': 0, 'removed': 0}, 'nothing else changed'
    assert not held_bytes() and not pending(), 'wiped by the next update'
    other.close()

    # screened again from its file; a file changed since counts as having held one, where the index keeps no text
    write(works, 'plain.md', '# Plain\n\nNothing to hide.\n')
    as_older(lambda: (ixw.update(), ixw.embed_missing()), ())
    h = ask("SELECT hash FROM sections WHERE path='plain.md'")[0]
    write(works, 'plain.md', '# Plain\n\nNothing to hide, still.\n')
    ixw.update()
    if np is not None:
        db = sqlite3.connect(ixw.store)
        left = db.execute('SELECT COUNT(*) FROM vectors WHERE hash=?', (h,)).fetchone()[0]
        db.close()
        assert left == (0 if indexer.CONTENTLESS else 1), left

    # ---- upkeep: an update or a run of vectors stops when asked, and the next goes on from there
    yd = os.path.join(TMP, 'yield')
    for i in range(5):
        write(yd, 'n%d.md' % i, '# N%d\n\nnote number %d\n' % (i, i))
    iy = indexer.Index(yd, embedder=Fake() if np is not None else None)
    asked = []

    def after(n):
        return lambda: asked.append(1) or len(asked) > n
    assert iy.update(should_yield=after(2)) == {'files': 2, 'changed': 2, 'removed': 0, 'yielded': True}
    assert iy.counts()['updated'] is None, 'a first pass that gave way: not indexed yet (note 206, Building it)'
    assert iy.update() == {'files': 5, 'changed': 3, 'removed': 0}, 'the rest; nothing dropped for not being reached'
    assert isinstance(iy.counts()['updated'], int), 'a pass through: indexed'
    # an index of another version: making an Index of it, opening it, reading it and marking it change nothing (the
    # panel, the searches and the daily mark only read); the indexer's update makes it again
    vd = os.path.join(TMP, 'other-version')
    write(vd, 'a.md', '# A\n\nanother version\n')
    indexer.Index(vd).update()
    vkw = os.path.join(indexer.cache_dir(vd), 'keywords.db')
    db = sqlite3.connect(vkw)
    db.execute("UPDATE meta SET value = '1' WHERE key = 'version'")
    db.commit()
    db.close()

    def held(path):        # an index's version, whether it is stamped updated and touched, its files and sections
        db = sqlite3.connect(path)
        try:
            return db.execute("SELECT (SELECT value FROM meta WHERE key = 'version'), "
                              "(SELECT COUNT(*) FROM meta WHERE key IN ('updated', 'touched')), "
                              "(SELECT COUNT(*) FROM files), (SELECT COUNT(*) FROM sections)").fetchone()
        finally:
            db.close()
    assert held(vkw) == ('1', 1, 1, 1)
    iv = indexer.Index(vd)
    assert (iv.touch(), indexer.open_index(vd) is not None, iv.counts()['files']) == (0, True, 1)
    assert held(vkw) == ('1', 1, 1, 1) and not indexer.indexed(vd), ('left as it was, and not indexed', held(vkw))
    assert iv.update(should_yield=lambda: True)['yielded'] and held(vkw) == (str(indexer.VERSION), 0, 0, 0), (
        'made again by an update, its pass not through: not indexed yet')
    assert iv.update() == {'files': 1, 'changed': 1, 'removed': 0} and indexer.indexed(vd), 'every file read again'

    # the daily mark writes the keyword index before the store (the class's rule): it waits for a keyword index another
    # process is writing (server.py --index), holding nothing of the store meanwhile, and is made once that one is done.
    # Written store first, the mark failed there and then: SQLite will not let a transaction that has read an index wait
    # to write it
    import threading
    tc = os.path.join(TMP, 'touch-order')
    write(tc, 'a.md', '# A\n\nalpha\n')
    it = indexer.Index(tc)
    it.update()
    writer, marked = sqlite3.connect(it.path), []
    writer.execute('BEGIN IMMEDIATE')
    th = threading.Thread(target=lambda: marked.append(it.touch()))
    th.start()
    time.sleep(0.5)                                         # the mark waits on the keyword index
    other = sqlite3.connect(it.store, timeout=0.5)
    try:
        other.execute('BEGIN IMMEDIATE')
        other.rollback()
        free = True
    except sqlite3.OperationalError:
        free = False
    finally:
        other.close()
        writer.rollback()
        writer.close()
    th.join(30)
    assert free and marked == [0], ('the store free while the mark waits; then the mark is made', free, marked)
    if np is not None:
        del asked[:]
        assert iy.embed_missing(batch=1, should_yield=after(2)) == 2 and iy.counts()['vectors'] == 2
        iy.embed_missing()
        now = time.time()
        assert iy.touch(now) == 0, 'made today: nothing to mark yet'
        now += 86400                                        # the next day: marked
        assert iy.touch(now) == 5 and iy.touch(now + 3600) == 0, 'marked used once a day'
        # two copies sharing a section: the second's mark that day passes over what the first marked
        d1, d2 = os.path.join(TMP, 'day1'), os.path.join(TMP, 'day2')
        for d in (d1, d2):
            write(d, 'a.md', '# Daily\n\nshared by two copies, daydreamer\n')
        dstore = os.path.join(TMP, 'day-vectors.db')
        ix1, ix2 = (indexer.Index(d, embedder=Fake(), store=dstore) for d in (d1, d2))
        for i in (ix1, ix2):
            i.update()
            i.embed_missing()
        sdb = sqlite3.connect(ix1.store)
        sdb.execute('UPDATE vectors SET used = 1')          # made long before that day
        sdb.commit()
        sdb.close()
        day = 20000 * 86400
        assert ix1.touch(now=day + 36000) > 0 and ix2.touch(now=day + 39600) == 0
        assert ix1.touch(now=day + 86400 + 36300) > 0, 'the next day, marked again'
        db = sqlite3.connect(iy.store)
        db.executemany('INSERT INTO vectors VALUES (?,?,?,?,?,?)', [(h, 'fake', bytes(64), 1.0, int(now - d * 86400), 1)
                       for h, d in (('aged-29', 29), ('aged-31', 31), ('aged-40', 40))])
        db.commit()
        db.close()
        assert [indexer.sweep(iy.store, now, limit=1), indexer.sweep(iy.store, now), indexer.sweep(iy.store, now)] == [1, 1, 0]
        db = sqlite3.connect(iy.store)
        assert db.execute("SELECT hash FROM vectors WHERE hash LIKE 'aged-%'").fetchall() == [('aged-29',)]
        db.close()
    # a copy that is gone; an older version's index once nothing has written it for a day, where a keyword index
    # carrying a version stands beside it (its making took the vectors in), else for 30 days
    assert (iy.dir, os.path.realpath(yd)) in indexer.indexes()
    gone = os.path.join(TMP, 'gone')
    write(gone, 'a.md', '# A\n\nalpha\n')
    ig = indexer.Index(gone)
    ig.update()
    shutil.rmtree(gone)
    alone = indexer.cache_dir(os.path.join(TMP, 'older'))
    write(alone, 'index.db', 'an older version\'s index')           # tidy goes by the file's times alone
    beside = os.path.join(TMP, 'beside')
    write(beside, 'a.md', '# A\n\nalpha\n')
    indexer.Index(beside).update()
    write(indexer.cache_dir(beside), 'index.db', 'an older version\'s index')
    t = time.time()
    for d in (alone, indexer.cache_dir(beside)):
        os.utime(os.path.join(d, 'index.db'), (t, t))
    assert indexer.tidy(now=t + 3600) == 1 and not os.path.exists(ig.path), 'the gone copy\'s keyword index'
    indexer.tidy(now=t + 2 * 86400)
    assert os.path.exists(os.path.join(alone, 'index.db')), 'alone, two days unwritten: kept, its vectors not taken in'
    assert not os.path.exists(os.path.join(indexer.cache_dir(beside), 'index.db')), 'beside a keyword index: gone'
    assert indexer.indexed(beside), 'and the keyword index stays'
    assert indexer.tidy(now=t + 31 * 86400) == 1 and not os.path.exists(alone), 'alone, 31 days: gone, its folder too'
    print('CODEINDEX OK')
finally:
    shutil.rmtree(TMP, ignore_errors=True)
