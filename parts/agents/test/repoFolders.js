'use strict';
// What the tests of the repos' skills share (note 253): repos made by hand in a temp folder, and a disk that can be
// changed and watched. A test loads the root's ownTemp before this, so that the folder goes as the test ends.
const fs = require('fs'), os = require('os'), path = require('path');

const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aw-repos-')));
const w = (p) => path.join(T, p);
const WHEN = new Date('2026-12-24T09:00:00Z'), LATER = new Date('2026-12-24T09:00:01Z');

function write(file, text, when = WHEN) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  fs.utimesSync(file, when, when);
}
const link = (to, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); if (fs.lstatSync(at, { throwIfNoEntry: false })) fs.unlinkSync(at); fs.symlinkSync(to, at); };
const words = (name, more = '') => `---\ndescription: For ${name}.\n${more}---\nThe words of ${name}.`;
const configOf = (origin) => `[core]\n\tbare = false\n[remote "upstream"]\n\turl = https://github.com/kim/fork.git\n${origin ? `[remote "origin"]\n\turl = ${origin}\n` : ''}`
  + '\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch "main"]\n\tremote = origin\n';
/** A clone at `name`, with a file for each name given. */
function repo(name, { origin = `git@github.com:acme/${path.basename(name)}.git`, skills = [], commands = [], agents = [], cursor = [] } = {}) {
  write(w(`${name}/.git/config`), configOf(origin));
  for (const s of skills) write(w(`${name}/.claude/skills/${s}/SKILL.md`), words(s));
  for (const c of commands) write(w(`${name}/.claude/commands/${c}.md`), words(c));
  for (const a of agents) write(w(`${name}/.claude/agents/${a}.md`), words(a));
  for (const s of cursor) write(w(`${name}/.cursor/skills/${s}/SKILL.md`), words(s));
  return w(name);
}

/** The disk with some calls of it changed: each stand-in gets the real call, then what the call was given. */
const disk = (changed) => ({ ...fs.promises, ...Object.fromEntries(Object.entries(changed).map(([name, f]) => [name, (...a) => f(fs.promises[name], ...a)])) });
/** One where a call fails for the paths that `is` picks. */
const failing = (code, name, is) => disk({ [name]: async (call, p, ...a) => { if (is(p)) throw Object.assign(new Error(code), { code }); return call(p, ...a); } });
/** A disk, watched: which calls there were, and how many at most at one time below one of `tops`. */
function watched(tops = [T], on = fs.promises) {
  const seen = { calls: [], most: 0, of: (...names) => seen.calls.filter(([name]) => names.includes(name)).map(([, p]) => p) }, now = new Map();
  seen.io = Object.fromEntries(Object.entries(on).filter(([, f]) => typeof f === 'function').map(([name, f]) => [name, async (p, ...a) => {
    const top = tops.find((t) => p === t || p.startsWith(t + path.sep));
    seen.calls.push([name, p]);
    now.set(top, (now.get(top) || 0) + 1);
    if (top) seen.most = Math.max(seen.most, now.get(top));
    try { return await f(p, ...a); } finally { now.set(top, now.get(top) - 1); }
  }]));
  return seen;
}

module.exports = { T, w, WHEN, LATER, write, link, words, configOf, repo, disk, failing, watched };
