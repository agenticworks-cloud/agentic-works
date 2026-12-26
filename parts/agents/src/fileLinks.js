'use strict';
// The files named in a message, as links (note 220, "Files named in a message"). It runs in the page: the function below
// is written into the page's script as source, so it must stand alone (no require, nothing from outside itself).
//
// The page can't see the disk, so it only marks what reads as a path, and asks the host. A mark becomes a link when the
// host says the file is there, and is taken off when it isn't: a word with a slash in it never turns into a dead link.

/**
 * @param {Document} doc
 * @param {(sid: string, paths: string[]) => void} ask  what is marked, a moment later, each path once
 * @param {(target: string) => void} open  a click: the file as openTarget reads it, `path#L12-L20`, its name encoded
 */
function fileLinks(doc, ask, open) {
  const SOON_MS = 30, AT_ONCE = 500;   // a transcript read back draws its messages in one go: they are asked about together
  const LINES = /^(.+?)(?:#L(\d+)(?:-L?(\d+))?|:(\d+)(?:-(\d+)|:\d+)?)?$/;
  // in running text: from the root, the home folder or a drive; or a relative one with a folder and an extension
  const IN_TEXT = /(?<![\w\/\\.~:@%+=&?#-])(?:(?:~\/|\/|[A-Za-z]:[\\\/])[^\s<>"'`|()\[\]{}*,;]+|(?:[\w.@+-]+\/)+[\w.@+-]*\.\w+(?:#L\d+(?:-L?\d+)?|:\d+(?:[:-]\d+)?)?)/g;
  const waiting = new Map();   // tab id -> the paths to ask about
  let timer = 0;

  /** What a text names: { path, from, to }, or null when it doesn't read as a path. A share (//host) is never asked about: looking there would call that computer. */
  function read(text) {
    const m = text.length <= 400 && !/[\r\n\0]/.test(text) ? LINES.exec(text) : null;
    if (!m || !/[\\\/]/.test(m[1]) || /^[\\\/]{2}/.test(m[1]) || /^[A-Za-z][A-Za-z0-9+.-]+:/.test(m[1])) return null;
    return { path: m[1], from: Number(m[2] || m[4]) || 0, to: Number(m[3] || m[5]) || 0 };
  }
  function later(sid, at) {
    if (!waiting.has(sid)) waiting.set(sid, new Set());
    waiting.get(sid).add(at.path);
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      const all = [...waiting]; waiting.clear();
      for (const [id, set] of all) { const paths = [...set]; for (let i = 0; i < paths.length; i += AT_ONCE) ask(id, paths.slice(i, i + AT_ONCE)); }
    }, SOON_MS);
  }
  /** A whole element that may name a file: inline code, a file tool's path. */
  function whole(sid, node) {
    const at = read(node.textContent);
    if (at) { node.classList.add('fp'); node.fileAt = at; later(sid, at); }
  }
  function split(sid, t) {
    const s = t.nodeValue; let done = 0, f = null, m;
    const re = new RegExp(IN_TEXT.source, 'g');
    while ((m = re.exec(s))) {
      const word = m[0].replace(/[.:!?\u2026]+$/, ''), at = read(word);
      if (!at) continue;
      f = f || doc.createDocumentFragment();
      if (m.index > done) f.append(doc.createTextNode(s.slice(done, m.index)));
      const n = doc.createElement('span'); n.className = 'fp'; n.textContent = word; n.fileAt = at; later(sid, at);
      f.append(n); done = m.index + word.length;
    }
    if (!f) return;
    if (done < s.length) f.append(doc.createTextNode(s.slice(done)));
    t.replaceWith(f);
  }
  /** A message drawn: what reads as a path in it, but in links, code blocks and tags. */
  function mark(sid, root) {
    for (const c of [...root.childNodes]) {
      if (c.nodeType === 3) split(sid, c);
      else if (c.nodeType !== 1 || /^(A|PRE|BUTTON|KBD|SAMP)$/.test(c.nodeName) || c.classList.contains('tag')) continue;
      else if (c.nodeName === 'CODE') whole(sid, c);
      else mark(sid, c);
    }
  }
  /** The host's answer, for the marks under `root`: `files` holds the whole path of each one asked about that is there. */
  function found(root, asked, files) {
    const told = new Set(asked);
    for (const n of root.querySelectorAll('.fp')) {
      const at = n.fileAt;
      if (!at || !told.has(at.path)) continue;
      const file = Object.prototype.hasOwnProperty.call(files, at.path) ? files[at.path] : '';
      if (file) {
        const a = doc.createElement('a'), lines = at.from ? '#L' + at.from + (at.to > at.from ? '-L' + at.to : '') : '';
        a.className = 'file'; a.href = '#'; a.title = file; a.textContent = n.textContent;   // a ticket's key linked inside it gives way
        const target = file.split('/').map(encodeURIComponent).join('/') + lines;
        a.addEventListener('click', (e) => { e.preventDefault(); open(target); });
        n.textContent = ''; n.append(a);
      }
      n.classList.remove('fp');
    }
  }
  return { mark, whole, found };
}

module.exports = { fileLinks };
