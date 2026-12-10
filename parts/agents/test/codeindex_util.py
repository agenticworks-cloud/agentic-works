"""What the codebase search tests share: throwaway files and git repositories, a fake embedder, a wait, and a request to
the search service. Imports without numpy: the fake embedder imports it only when it makes a vector."""
import hashlib
import json
import os
import socket
import subprocess
import sys
import time

CODEINDEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'codeindex')
if CODEINDEX not in sys.path:
    sys.path.insert(0, CODEINDEX)
import indexer  # noqa: E402


def write(root, rel, text, mode='w'):
    p = os.path.join(root, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, mode) as f:
        f.write(text)


def git(root, *args):
    subprocess.run(['git', '-C', root, *args], check=True, capture_output=True)


def commit(root, msg='c'):
    """Everything in the tree, committed."""
    git(root, 'add', '-A')
    git(root, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', msg)


def repo(tmp, name):
    root = os.path.join(tmp, name)
    os.makedirs(root)
    git(root, 'init', '-q')
    write(root, 'src/gateway.py', 'import os\n\n\ndef gatewaySetup(url):\n    """Point the client at the gateway."""\n    return url\n\n\nclass Relay:\n    def forward(self):\n        return 1\n')
    write(root, 'docs/notes/101-relay.md', '# 101 — The relay\n\nIntro.\n\n## How a response model is read\n\nThe relay reads the deployment header.\n\n## Cost\n\nPrices per token.\n')
    write(root, 'README.md', 'The project.\n' + 'Line about nothing.\n' * 150)
    write(root, 'package-lock.json', '{"lock": true}\n')
    write(root, 'logo.png', 'not really a png\n')
    write(root, 'node_modules/x/index.js', 'module.exports = 1\n')
    write(root, '.gitignore', 'secret.env\n')
    write(root, 'secret.env', 'TOKEN=abc\n')
    write(root, 'big.txt', 'x' * (300 * 1024))
    write(root, 'latin1.txt', b'caf\xe9\n', 'wb')
    commit(root, 'one')
    write(root, 'scripts/untracked_tool.sh', '#!/bin/sh\necho "rotate the signing keys"\n')
    return root


def many(tmp, name, n=20):
    """A committed repository of n Markdown files of one section each, no two alike, none with a word the tests search
    for: each file's words are made up from its number, a syllable a digit (n07.md: "ki kira kito")."""
    root = os.path.join(tmp, name)
    os.makedirs(root)
    git(root, 'init', '-q')
    for k in range(n):
        w = ''.join(('ba', 'ce', 'di', 'fo', 'gu', 'ha', 'je', 'ki', 'lo', 'mu')[int(d)] for d in str(k))
        write(root, 'n%02d.md' % k, '# Note %d\n\n%s %sra %sto\n' % (k, w, w, w))
    commit(root)
    return root


class Fake:
    """An embedder with no model: a vector per word, hashed into 64 dimensions. `calls` counts the texts embedded, by
    every instance; each batch waits `delay` seconds, as a model takes its time."""
    model_name = 'fake'
    calls = 0

    def __init__(self, delay=0.0):
        self.delay = delay

    def available(self):
        return True

    def _v(self, t):
        import numpy as np
        v = np.zeros(64, np.float32)
        for w in indexer.words(t).split():
            v[int(hashlib.md5(w.encode()).hexdigest(), 16) % 64] += 1
        return v / (np.linalg.norm(v) or 1)

    def passages(self, texts):
        import numpy as np
        Fake.calls += len(texts)
        time.sleep(self.delay)
        return np.array([self._v(t) for t in texts])

    def query(self, t):
        return self._v(t)


def wait_for(pred, timeout=10.0, step=0.05):
    """Whether pred() comes true within timeout seconds, asked every step."""
    until = time.time() + timeout
    while not pred():
        if time.time() >= until:
            return False
        time.sleep(step)
    return True


def call(sock, req, timeout=5.0):
    """One request to the search service's socket, and its answer: a JSON line each way. None when it cannot connect,
    or no whole answer comes within timeout seconds."""
    until = time.time() + timeout
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(timeout)
            s.connect(sock)
            s.sendall((json.dumps(req) + '\n').encode())
            got = b''
            while not got.endswith(b'\n'):
                s.settimeout(max(0.01, until - time.time()))
                chunk = s.recv(65536)
                if not chunk:
                    return None
                got += chunk
        return json.loads(got)
    except (OSError, ValueError):
        return None
