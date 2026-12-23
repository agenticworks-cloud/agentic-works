"""Codebase search (codeindex/): the indexer, against throwaway git repositories. No model is loaded: the vector path
runs on a fake embedder. The tabs' servers are tested with the service, in codeservice_test.py."""
import errno
import gc
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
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
    F = tempfile.mkdtemp(dir=TMP); repo(F, 'r'); write(F, 'x.md', '# x\n'); write(os.path.join(F, 'sub'), 'y.md', '# y\n')
    assert indexer.list_files(F, indexer.Ignore(F)) == ['sub/y.md', 'x.md']
    old = os.environ.get('HOME'); os.environ['HOME'] = F
    try:
        assert indexer.list_files(F, indexer.Ignore(F)) == []
    finally:
        os.environ['HOME'] = old
    cap = indexer.MAX_FILES; indexer.MAX_FILES = 3
    try:
        big = repo(tempfile.mkdtemp(dir=TMP), 'big'); [write(big, f'f{i}.md', '# f\n') for i in range(5)]; commit(big, 'five')
        loose = tempfile.mkdtemp(dir=TMP); [write(loose, f'f{i}.md', '# f\n') for i in range(5)]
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
    assert not os.path.exists(os.path.join(ix.dir, 'vectors.bin')), 'no embedder: no file of vectors'

    # ---- the store: a keyword index per copy, one vector store per machine (note 241, Building it)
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
        # a file with Windows line endings, or a carriage return alone in a line: its sections get their vectors as any
        # other's. The text a vector is made from is the text the keyword pass hashed, its line endings as they are
        crlf = os.path.join(TMP, 'crlf')
        write(crlf, 'win.md', b'# Ferry\r\n\r\nThe ferry crosses at noon.\r\n\r\n## Return\r\n\r\nBack at\rdusk.\r\n', 'wb')
        ic = indexer.Index(crlf, embedder=Fake())
        ic.update()
        ic.embed_missing()
        assert (ic.counts()['sections'], ic.counts()['vectors']) == (2, 2), ic.counts()
        # another copy of the repository: its own keyword index, the vectors the first one made
        twin = os.path.join(TMP, 'one-copy')
        shutil.copytree(root, twin, symlinks=True)
        ixt = indexer.Index(twin, embedder=Fake())
        ixt.update()
        calls = Fake.calls
        assert ixt.embed_missing() == 0 and Fake.calls == calls, 'a copy finds its vectors made'
        assert ixt.counts()['vectors'] == ixt.counts()['sections']

        # a search turns its words into a vector once, however many copies it covers (note 241, Made fast on 2026-12-19)
        class Counted(indexer.Embedder):
            """The real embedder's queries, on a model that counts the texts it is given."""
            texts = []

            def available(self):
                return True

            def _load(self):
                self.used = time.time()
                return self

            def embed(self, texts, batch_size=None):
                Counted.texts += list(texts)
                return [Fake()._v(t) for t in texts]
        counted = Counted(model='fake')
        for r in (root, twin, root):
            assert indexer.Index(r, embedder=counted).search('relay deployment header')[0] == 'meaning'
        assert Counted.texts == ['relay deployment header'], Counted.texts
        # the last 16 queries' vectors kept (QUERIES): the newest is not made again, the first made is let go first
        Counted.texts = []
        asked = ['tern %d' % i for i in range(indexer.QUERIES + 1)]
        for text in asked + [asked[-1], asked[0]]:
            counted.query(text)
        assert Counted.texts == asked + [asked[0]], ('the newest kept, the oldest made again', Counted.texts)
        # the best section of each file, the most similar first, a tie by the section's place; among the 4,000 best
        sims = np.array([0.1, 0.9, 0.8, 0.85, 0.2, 0.9], np.float32)
        assert list(indexer.best(sims, np.array([0, 1, 1, 2, 3, 4], np.int32), 3)) == [1, 5, 3]
        assert list(indexer.best(sims, np.array([0, 1, 1, 2, 3, 4], np.int32), 9)) == [1, 5, 3, 4, 0]
        crowd, crowd_files = np.concatenate([np.ones(5000), [0.5]]).astype(np.float32), np.array([0] * 5000 + [1], np.int32)
        assert [int(crowd_files[i]) for i in indexer.best(crowd, crowd_files, 2)] == [0], 'one file fills the 4,000'
        wide, wide_files = np.concatenate([np.ones(100), [0.5]]).astype(np.float32), np.array([0] * 100 + [1], np.int32)
        assert [int(wide_files[i]) for i in indexer.best(wide, wide_files, 2)] == [0, 1], 'looked further for a second'
        # ties where the candidates are cut off: every row as similar as the last taken comes in, so the earlier row is
        # still the one shown, as by a sort of them all
        rng = np.random.default_rng(206)
        for _ in range(200):
            tied = rng.choice(np.array([0.1, 0.2, 0.3, 0.4, 0.5], np.float32), 300)
            tied_files = rng.integers(0, 40, 300).astype(np.int32)
            order = np.argsort(-tied, kind='stable')
            _, first = np.unique(tied_files[order], return_index=True)
            assert list(indexer.best(tied, tied_files, 5)) == list(order[np.sort(first)][:5]), (tied, tied_files)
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
        rows = lambda i: len(i._vectors().scales)
        assert rows(iw2) == 30
        iw.embed_missing()                                   # the three the two copies share, made by the first
        assert rows(iw2) == 30, 'not read again at once for another copy'
        assert rows(indexer.Index(wr2, embedder=Fake())) == 30, 'nor from its file'
        reread, indexer.REREAD_S = indexer.REREAD_S, 0       # a minute on
        try:
            assert rows(iw2) == 33
        finally:
            indexer.REREAD_S = reread
        iw2.update()                                         # its next keyword pass, nothing in it changed
        assert rows(indexer.Index(wr2, embedder=Fake())) == 33, 'its file written again, with what the other made'
        write(wr2, 'walrus0.md', '# Walrus 0\n\nThe walrus tusk ledger, part zero.\n')
        iw2.update()
        assert rows(iw2) == 32, 'its own change: at once'

        # ---- each copy's vectors in a file of its own beside its keyword index, with each row's file, lines and name:
        # written by the indexer, only read by a search, which reads nothing of the store (note 241, Made fast)
        fr = many(TMP, 'filed', 12)
        fstore = os.path.join(TMP, 'filed-vectors.db')
        ixf = indexer.Index(fr, embedder=Fake(), store=fstore)
        ixf.update()
        vfile = os.path.join(ixf.dir, 'vectors.bin')
        assert ixf.embed_missing() == 12 and os.path.exists(vfile)
        search = indexer.Index(fr, embedder=Fake(), store=fstore)   # a search's, as the service makes it
        moved = [f for f in (fstore, fstore + '-wal', fstore + '-shm') if os.path.exists(f)]
        for f in moved:
            os.rename(f, f + '.away')                               # the store out of reach
        reread, indexer.REREAD_S = indexer.REREAD_S, 0              # a minute on: with every section's, still the file
        try:
            c = search.counts()
            assert (c['files'], c['sections'], c['vectors']) == (12, 12, 12), c
            mode, hits = search.search('ki kira kito')
            assert mode == 'meaning' and (hits[0]['path'], hits[0]['start'], hits[0]['name']) == ('n07.md', 1, 'Note 7'), hits
            assert not os.path.exists(fstore), 'nothing of the store read, nor made'
        finally:
            indexer.REREAD_S = reread
            for f in moved:
                os.rename(f + '.away', f)
        # the file and the store give the same hits, in the same order; a search through the store writes no file
        from_file = search.meaning('ba bara bato', 5)
        os.remove(vfile)
        assert indexer.Index(fr, embedder=Fake(), store=fstore).meaning('ba bara bato', 5) == from_file
        assert not os.path.exists(vfile), 'a search writes no file'
        ixf.update()
        assert os.path.exists(vfile), 'the next keyword pass writes it'
        # and a pass, or a run of vectors, with nothing new leaves it as it is
        stamp = lambda: (os.stat(vfile).st_ino, os.stat(vfile).st_mtime_ns)
        before_pass = stamp()
        ixf.update()
        ixf.embed_missing()
        assert stamp() == before_pass, 'not written again'
        # a change, the file written again: the search that has the file reads it at once
        write(fr, 'heron.md', '# Heron\n\nThe heron waits by the weir.\n')
        ixf.update()
        ixf.embed_missing()
        assert search.search('heron weir')[1][0]['path'] == 'heron.md'
        # a file cut short or not one: passed over, the copy read through the store, and the next pass writes it again.
        # So is one whose ending is whole but whose account of itself is not as written: a count missing, or not a
        # number, or an array not of its type, or not as long as the rows say (the vectors: the rows times their size)
        good = open(vfile, 'rb').read()

        def said(change):
            n = int.from_bytes(good[-16:-8], 'little')
            info = json.loads(good[-16 - n:-16])
            change(info)
            s = json.dumps(info).encode()
            return good[:-16 - n] + s + len(s).to_bytes(8, 'little') + good[-8:]
        for bad in (b'', good[:len(good) // 2], good[:-1] + b'x', bytes(64) + good[-16:],
                    said(lambda i: i.pop('sections')), said(lambda i: i.update(rows=float(i['rows']))),
                    said(lambda i: i.update(at='now')), said(lambda i: i.update(arrays=[])),
                    said(lambda i: i['arrays']['vec'].__setitem__(1, 'u1')),
                    said(lambda i: i['arrays']['file'].__setitem__(1, '<f4')),
                    said(lambda i: i['arrays']['scale'].__setitem__(2, i['rows'] - 1)),
                    said(lambda i: i['arrays']['vec'].__setitem__(2, i['rows'] * i['dim'] - 1))):
            with open(vfile, 'wb') as f:
                f.write(bad)
            assert indexer.read_tail(vfile) is None and indexer.load_vectors(vfile) is None, len(bad)
            assert indexer.Index(fr, embedder=Fake(), store=fstore).search('heron weir')[1][0]['path'] == 'heron.md'
        # a row's file number past the list of paths, or the names' places out of order: its vectors are not taken (its
        # counts still are), and the next pass writes it again, though what it says of itself is whole
        with open(vfile, 'wb') as f:
            f.write(good)
        arrays = indexer.read_tail(vfile)['arrays']
        for name, value in (('file', 10 ** 6), ('file', -1), ('name_at', 10 ** 6)):
            at = arrays[name][0] + (indexer.SIZES[arrays[name][1]] if name == 'name_at' else 0)
            size = indexer.SIZES[arrays[name][1]]
            broken = good[:at] + value.to_bytes(size, 'little', signed=True) + good[at + size:]
            with open(vfile, 'wb') as f:
                f.write(broken)
            assert indexer.read_tail(vfile) and indexer.load_vectors(vfile) is None, (name, value)
            assert indexer.Index(fr, embedder=Fake(), store=fstore).search('heron weir')[1][0]['path'] == 'heron.md'
        ixf.update()
        assert open(vfile, 'rb').read() != broken and indexer.load_vectors(vfile).info['rows'] == 13, 'written again'
        # the file of a keyword index deleted and built again, at the same generation: not taken, for its vectors nor
        # for its counts. It went with the index
        gen, old = ixf.generation(), open(vfile, 'rb').read()
        assert indexer.remove_index(fr) and not os.path.exists(vfile), 'the copy\'s file goes with its keyword index'
        write(fr, 'n07.md', '# Seven\n\nki kira kito, written again\n')
        write(fr, 'egret.md', '# Egret\n\nThe egret stands in the shallows.\n')
        ixg = indexer.Index(fr, embedder=Fake(), store=fstore)
        ixg.update()
        ixg.embed_missing()
        db = sqlite3.connect(ixg.path)
        db.execute("UPDATE meta SET value = ? WHERE key = 'generation'", (str(gen),))
        db.commit()
        db.close()
        with open(vfile, 'wb') as f:
            f.write(old)
        hits = indexer.Index(fr, embedder=Fake(), store=fstore).search('ki kira kito')[1]
        assert (hits[0]['path'], hits[0]['name']) == ('n07.md', 'Seven'), ('not the file of the index before', hits)
        c = indexer.Index(fr, embedder=Fake(), store=fstore).counts()
        assert (c['files'], c['sections'], c['vectors']) == (14, 14, 14), ('nor its counts', c)
        # an index of 1.1.49, which had no file: no mark and no file. Searched by meaning through the store until its next
        # pass gives it a mark and writes the file, which the same search's Index then reads, counting nothing again
        ob = many(TMP, 'before-file', 6)
        ixo = indexer.Index(ob, embedder=Fake(), store=os.path.join(TMP, 'before-file-vectors.db'))
        ixo.update()
        ixo.embed_missing()
        os.remove(ixo.vectors_file)
        db = sqlite3.connect(ixo.path)
        db.execute("DELETE FROM meta WHERE key = 'made'")
        db.commit()
        db.close()
        search = indexer.Index(ob, embedder=Fake(), store=ixo.store)
        assert search.search('ki kira kito')[0] == 'meaning' and search.count_reads == 1
        assert ixo.update() == {'files': 6, 'changed': 0, 'removed': 0} and os.path.exists(ixo.vectors_file)
        db = sqlite3.connect(ixo.path)
        assert db.execute("SELECT value FROM meta WHERE key = 'made'").fetchone(), 'its mark, from that pass'
        db.close()
        assert search.search('ki kira kito')[0] == 'meaning' and search.count_reads == 1, 'its file read, its counts too'
        assert search._matrix.info == indexer.read_tail(ixo.vectors_file), 'the file\'s vectors'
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
                """SQLite's steps, in hundreds, to read the copy's count and vectors afresh, and the panel's count:
                through the store, as without the copy's file."""
                if os.path.exists(os.path.join(ixs.dir, 'vectors.bin')):
                    os.remove(os.path.join(ixs.dir, 'vectors.bin'))
                steps, connect = [0], sqlite3.connect

                def counted(*a, **k):
                    db = connect(*a, **k)
                    db.set_progress_handler(lambda: steps.__setitem__(0, steps[0] + 1), 100)
                    return db
                sqlite3.connect = counted
                try:
                    ixs._matrix = ixs._counts = None
                    assert (ixs.counts()['vectors'], len(ixs._vectors().scales), indexer.counts(small, 'fake')['vectors']) == (3, 3, 3)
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

    # ---- credentials (note 240, What is indexed; 2026-12-05: gcloud's token cache, at the root of a folder that is no
    # repository, was indexed, its token kept in the index's text). Each fake one below is built from pieces, so this file
    # holds none whole, and the secret check on what tools print (note 720) never takes it for one.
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

    # nor in the copy's file of vectors, which holds each section's name: an older version's section named for a token
    # goes from it with the section, the file written again. The file goes with the section too when the update that
    # drops it gives way before its end, or has no embedder to write the file again with; the next pass through with an
    # embedder writes it again
    if np is not None:
        def headed(name):
            hd = os.path.join(TMP, name)
            write(hd, 'a.md', '# Plain\n\nNothing here.\n\n## ' + TOKEN + '\n\nThe token above.\n')
            write(hd, 'b.md', '# Other\n\nNothing there.\n')
            ihd = indexer.Index(hd, embedder=Fake(), store=os.path.join(TMP, name + '-vectors.db'))
            as_older(lambda: (ihd.update(), ihd.embed_missing()), ())
            vb = os.path.join(ihd.dir, 'vectors.bin')
            assert MARK.encode() in open(vb, 'rb').read(), 'an older version\'s section, named for the token'
            return ihd, vb

        def held(ix):      # the token's characters, in any of the copy's files
            return [f for f in sorted(os.listdir(ix.dir)) if MARK.encode() in open(os.path.join(ix.dir, f), 'rb').read()]
        ihd, vb = headed('heading')
        ihd.update()
        assert held(ihd) == [] and os.path.exists(vb), 'gone from the file with its section, the file written again'
        ihd, vb = headed('heading-yield')
        asked = []
        assert ihd.update(should_yield=lambda: asked.append(1) or len(asked) > 1).get('yielded'), 'gave way after a.md'
        assert held(ihd) == [] and not os.path.exists(vb), ('a pass that gave way: the file gone', held(ihd))
        ihd.update()
        assert held(ihd) == [] and os.path.exists(vb), 'the next pass through writes it again'
        ihd, vb = headed('heading-bare')
        indexer.Index(ihd.root, store=ihd.store).update()
        assert held(ihd) == [] and not os.path.exists(vb), ('an update with no embedder: the file gone', held(ihd))
        # and one being written at that moment from a reading before the drop (another process's run of vectors) is not
        # put in its place
        ihd, vb = headed('heading-race')
        os.remove(vb)                                       # to be written again at the end of a run of vectors
        real, raced = ihd._read, []

        def read_then_drop(db, model, each=None):
            info = real(db, model, each)
            if each and not raced:                          # the reading done: another process's update drops it
                raced.append(indexer.Index(ihd.root, store=ihd.store).update())
            return info
        ihd._read = read_then_drop
        ihd.embed_missing()
        assert raced and held(ihd) == [] and not os.path.exists(vb), ('written from before the drop', held(ihd))
        # a file written from a reading the keyword index has since moved on from is not put in place, over the one
        # another process's pass wrote meanwhile from the index as it is
        ixn = indexer.Index(many(TMP, 'overtaken', 4), embedder=Fake(), store=os.path.join(TMP, 'overtaken-vectors.db'))
        ixn.update()
        ixn.embed_missing()
        os.remove(ixn.vectors_file)
        real_n, passed = ixn._read, []

        def read_then_pass(db, model, each=None):
            info = real_n(db, model, each)
            if each and not passed:                         # the reading done: another process's pass, and its file
                write(ixn.root, 'n00.md', '# Note 0\n\nba bara bato, written again\n')
                passed.append(indexer.Index(ixn.root, embedder=Fake(), store=ixn.store).update())
            return info
        ixn._read = read_then_pass
        ixn.embed_missing()
        assert passed and (indexer.read_tail(ixn.vectors_file) or {}).get('gen') == ixn.generation(), 'the newer stays'
        # nor left in place when the index moves on just as it is put there, too late for that pass to see it
        ixm = indexer.Index(many(TMP, 'moved-on', 4), embedder=Fake(), store=os.path.join(TMP, 'moved-on-vectors.db'))
        ixm.update()
        ixm.embed_missing()
        os.remove(ixm.vectors_file)
        real_replace = os.replace

        def replace_then_pass(src, dst):
            real_replace(src, dst)
            if dst == ixm.vectors_file:                     # in place: another process's pass commits at that moment
                os.replace = real_replace
                write(ixm.root, 'n00.md', '# Note 0\n\nba bara bato, written again\n')
                indexer.Index(ixm.root, store=ixm.store).update()
        os.replace = replace_then_pass
        try:
            ixm.embed_missing()
        finally:
            os.replace = real_replace
        assert not os.path.exists(ixm.vectors_file), 'its reading out of date: taken away again'
        # a pass cut short (as by a crash) once it has committed part of its work, which it does every 200 files
        # changed: what it committed moves the generation, so the file of before is not taken; a section it dropped for
        # holding a credential takes the file with it then, and the next pass wipes the keyword index of it
        hc = os.path.join(TMP, 'heading-crash')
        write(hc, 'a.md', '# Plain\n\nNothing here.\n\n## ' + TOKEN + '\n\nThe token above.\n')
        for i in range(210):
            write(hc, 'n%03d.md' % i, '# Note %d\n\nnote number %d\n' % (i, i))
        ihc = indexer.Index(hc, embedder=Fake(), store=os.path.join(TMP, 'heading-crash-vectors.db'))
        as_older(lambda: (ihc.update(), ihc.embed_missing()), ())
        assert MARK.encode() in open(ihc.vectors_file, 'rb').read()
        gen, real_chunks, calls = ihc.generation(), indexer.chunks, []

        def cut_short(rel, text):
            calls.append(rel)
            if len(calls) > 200:                            # a.md and 199 more committed; the process ends
                raise RuntimeError('cut short')
            return real_chunks(rel, text)
        indexer.chunks = cut_short
        try:
            ihc.update()
        except RuntimeError:
            pass
        finally:
            indexer.chunks = real_chunks
        gc.collect()            # its connection, left open, closed as by the process's end: only the collector frees it
        assert ihc.generation() != gen and not os.path.exists(ihc.vectors_file), (ihc.generation(), gen, held(ihc))
        ihc.update()
        assert held(ihc) == [] and os.path.exists(ihc.vectors_file), ('wiped by the next pass, file written', held(ihc))
        # a vectors file that cannot be written is only not written: the pass's or the run's work stands, and is reported
        ixe = indexer.Index(many(TMP, 'unwritten', 3), embedder=Fake(), store=os.path.join(TMP, 'unwritten-vectors.db'))

        def locked(db, model, each=None):
            raise sqlite3.OperationalError('database is locked')
        ixe._read = locked
        assert ixe.update() == {'files': 3, 'changed': 3, 'removed': 0} and ixe.progress['phase'] == 'idle'
        assert ixe.embed_missing() == 3 and ixe.progress['phase'] == 'idle'
        assert [f for f in os.listdir(ixe.dir) if f.startswith('vectors.bin')] == [], 'nor half of one left'
        # so is one the disk has no room for: what was written of it goes too
        ixfull = indexer.Index(many(TMP, 'disk-full', 3), embedder=Fake(), store=os.path.join(TMP, 'full-vectors.db'))
        real_fsync = os.fsync

        def no_room(fd):
            raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))
        os.fsync = no_room
        try:
            assert ixfull.update() == {'files': 3, 'changed': 3, 'removed': 0} and ixfull.progress['phase'] == 'idle'
            assert ixfull.embed_missing() == 3 and ixfull.progress['phase'] == 'idle'
        finally:
            os.fsync = real_fsync
        assert [f for f in os.listdir(ixfull.dir) if f.startswith('vectors.bin')] == [], 'nor half of one left'
        # and after a wipe, the update waits as long as before on another process's write: the wipe's shorter wait was
        # for the wipe alone
        ihd, vb = headed('heading-busy')
        real_wipe, holding = ihd.wipe, threading.Event()

        def hold():                                         # another process writes for 0.3 s
            other = sqlite3.connect(ihd.path)
            other.execute('BEGIN IMMEDIATE')
            holding.set()
            time.sleep(0.3)
            other.rollback()
            other.close()

        def wipe_then_hold(db):
            done = real_wipe(db)
            threading.Thread(target=hold).start()
            holding.wait()
            return done
        ihd.wipe = wipe_then_hold
        wait, indexer.WIPE_WAIT_MS = indexer.WIPE_WAIT_MS, 50
        try:
            ihd.update()
        finally:
            indexer.WIPE_WAIT_MS = wait
        assert os.path.exists(vb), 'its file written once the other is done'

    # ---- upkeep: an update or a run of vectors stops when asked, and the next goes on from there
    yd = os.path.join(TMP, 'yield')
    for i in range(5):
        write(yd, 'n%d.md' % i, '# N%d\n\nnote number %d\n' % (i, i))
    iy = indexer.Index(yd, embedder=Fake() if np is not None else None)
    asked = []

    def after(n):
        return lambda: asked.append(1) or len(asked) > n
    assert iy.update(should_yield=after(2)) == {'files': 2, 'changed': 2, 'removed': 0, 'yielded': True}
    assert iy.counts()['updated'] is None, 'a first pass that gave way: not indexed yet (note 241, Building it)'
    assert not os.path.exists(os.path.join(iy.dir, 'vectors.bin')), 'nor its file of vectors written'
    assert iy.update() == {'files': 5, 'changed': 3, 'removed': 0}, 'the rest; nothing dropped for not being reached'
    assert isinstance(iy.counts()['updated'], int), 'a pass through: indexed'
    assert np is None or os.path.exists(os.path.join(iy.dir, 'vectors.bin')), 'and its file written'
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
    # made again, it takes nothing from the vectors file of the index before, even where nothing in its pass changes
    # its generation: a tree left empty
    if np is not None:
        ve = os.path.join(TMP, 'remade')
        write(ve, 'a.md', '# A\n\nremade\n')
        ive = indexer.Index(ve, embedder=Fake())
        ive.update()
        ive.embed_missing()
        db = sqlite3.connect(ive.path)
        db.execute("UPDATE meta SET value = '1' WHERE key = 'version'")
        db.commit()
        db.close()
        os.remove(os.path.join(ve, 'a.md'))
        g = ive.generation()
        ive.update()
        assert ive.generation() == g and indexer.Index(ve, embedder=Fake()).counts()['sections'] == 0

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
        yfile = os.path.join(iy.dir, 'vectors.bin')
        assert indexer.read_tail(yfile)['rows'] == 0, 'a run stopped short writes no file: the next goes on'
        iy.embed_missing()
        assert indexer.read_tail(yfile)['rows'] == 5, 'the run that finished writes it'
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
    ig = indexer.Index(gone, embedder=Fake() if np is not None else None)
    ig.update()
    ig.embed_missing()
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
    # a vectors file left without its keyword index goes; one left half written, once nothing has written it for a day
    orphan = indexer.cache_dir(os.path.join(TMP, 'orphan'))
    write(orphan, 'vectors.bin', 'a copy\'s vectors, its keyword index gone')
    halves = [os.path.join(indexer.cache_dir(beside), 'vectors.bin.%s.tmp' % x) for x in ('0a0a0a0a', '0b0b0b0b')]
    for p, at in zip(halves, (t, t + 2 * 86400 - 60)):
        write(os.path.dirname(p), os.path.basename(p), 'half written')
        os.utime(p, (at, at))
    assert indexer.tidy(now=t + 3600) == 1 and not os.path.exists(ig.path), 'the gone copy\'s keyword index'
    assert not os.path.exists(ig.dir), 'its file of vectors, and its folder'
    assert not os.path.exists(os.path.join(orphan, 'vectors.bin')), 'a vectors file without its keyword index'
    assert all(map(os.path.exists, halves)), 'half written an hour ago: kept, as it may be being written still'
    indexer.tidy(now=t + 2 * 86400)
    assert [os.path.exists(p) for p in halves] == [False, True], 'unwritten for two days: gone; for a minute: kept'
    assert os.path.exists(os.path.join(alone, 'index.db')), 'alone, two days unwritten: kept, its vectors not taken in'
    assert not os.path.exists(os.path.join(indexer.cache_dir(beside), 'index.db')), 'beside a keyword index: gone'
    assert indexer.indexed(beside), 'and the keyword index stays'
    assert indexer.tidy(now=t + 31 * 86400) == 1 and not os.path.exists(alone), 'alone, 31 days: gone, its folder too'
    print('CODEINDEX OK')
finally:
    shutil.rmtree(TMP, ignore_errors=True)
