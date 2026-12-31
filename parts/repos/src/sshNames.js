'use strict';
// The names a user gives GitHub in ~/.ssh/config (`Host github.com-work`, `HostName github.com`), as people with two
// accounts do to have a key for each. A clone's origin then has the name: git@github.com-work:acme/app.git.
//
// The config is read here, not asked of `ssh -G`: that runs the commands a `Match exec` names, and the scan of a
// workspace asks for each clone in it.
const fs = require('fs');
const os = require('os');
const path = require('path');

const GITHUB = new Set(['github.com', 'ssh.github.com']);   // the second is GitHub's own, for ssh over port 443

/** Whether `word` is as `pattern` has it, `*` for any run and `?` for one character. No RegExp: one with several `*` can
 *  take for ever, and the word comes from whatever folder is in a workspace. */
function fits(pattern, word) {
  let p = 0, w = 0, star = -1, from = 0;
  while (w < word.length) {
    if (pattern[p] === '*') { star = p++; from = w; }
    else if (p < pattern.length && (pattern[p] === '?' || pattern[p] === word[w])) { p++; w++; }
    else if (star >= 0) { p = star + 1; w = ++from; }   // the last `*` takes one more
    else return false;
  }
  while (pattern[p] === '*') p++;
  return p === pattern.length;
}

/** A config line's words, the keyword first and in lower case: `Host a "b c"`, `HostName = x`, with no remark. */
function wordsOf(line) {
  const [, keyword, rest] = /^\s*([a-z]+)(?:\s*=\s*|\s+)(.*)$/i.exec(line) || [];
  if (!keyword) return [];
  const words = [];
  for (const m of rest.matchAll(/"([^"]*)"|(#.*)|([^\s"]+)/g)) {
    if (m[2]) break;
    words.push(m[1] ?? m[3]);
  }
  return [keyword.toLowerCase(), ...words];
}

/** Whether a Host line's names hold for `host`: one of them does, and none with a `!` before it. */
function holdsFor(names, host) {
  return names.some((n) => !n.startsWith('!') && fits(n, host)) && !names.some((n) => n.startsWith('!') && fits(n.slice(1), host));
}

/** Whether a Match holds for `host`: true, false, or null when it asks for something not known here, such as a command's
 *  answer. */
function matches(words, host) {
  if (words.length === 1 && words[0].toLowerCase() === 'all') return true;
  const names = words.findIndex((w) => /^(original)?host$/i.test(w));
  return names >= 0 && !holdsFor((words[names + 1] || '').split(','), host) ? false : null;
}

/** The files an Include names: from ~/.ssh when it is no full path, and with a pattern in its last part at most. */
function includedBy(word, home) {
  const at = path.resolve(home, '.ssh', word.startsWith('~/') ? path.join(home, word.slice(2)) : word);
  const name = path.basename(at), dir = path.dirname(at);
  if (!/[*?]/.test(name)) return [at];
  try {
    return fs.readdirSync(dir).filter((f) => (name.startsWith('.') || !f.startsWith('.')) && fits(name, f)).sort().map((f) => path.join(dir, f));
  } catch { return []; }
}

/**
 * The first HostName a config file has for `host`, the one ssh takes; '' for none, or no such file; null when that can't
 * be told, as it stands under a Match that may hold. `read` has the files read already: none counts twice, so ones that
 * include each other end.
 */
function hostNameIn(file, host, home, read = new Set()) {
  if (read.has(file)) return '';
  read.add(file);
  let text = '';
  try { if (fs.statSync(file).isFile()) text = fs.readFileSync(file, 'utf8'); } catch { return ''; }
  let holds = true;   // what stands before the first Host is for every name
  for (const line of text.split(/\r?\n/)) {
    const [keyword, ...words] = wordsOf(line);
    if (keyword === 'host') holds = holdsFor(words, host);
    else if (keyword === 'match') holds = matches(words, host);
    else if (holds === false) continue;
    else if (keyword === 'hostname' && words[0]) return holds && words[0].replace(/%h/g, () => host);
    else if (keyword === 'include') {
      for (const f of words.flatMap((w) => includedBy(w, home))) {
        const found = hostNameIn(f, host, home, read);
        if (found !== '') return holds && found;
      }
    }
  }
  return '';
}

/** Whether ssh, given `host`, goes to GitHub: its own name, or one the user's ssh config has for it. */
function isGitHub(host, home = os.homedir()) {
  return GITHUB.has(host) || GITHUB.has(String(hostNameIn(path.join(home, '.ssh', 'config'), host, home)).toLowerCase());
}

module.exports = { isGitHub };
