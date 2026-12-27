'use strict';
// The skills Codex loads for a folder, read from the files it reads them from, with no Codex started (note 101, The
// Skills list). The rules are Codex 0.159.0's; test/codexSkills.test.js holds them against the bundled one. Not read
// here: inline tables in config.toml; a project's own config.toml, the computer's and a profile's; a skill kept for
// another OpenAI product (its agents/openai.yaml); plugins in the Agent Plugins format (a plugin.json at their top); and
// what goes by the sign-in: whether each of the ChatGPT account's plugins is on, which no file says, and which of OpenAI's
// own marketplaces a chat leaves out. Listed, though Codex refuses it: a skill whose name is over 64 characters, or whose
// front matter isn't YAML.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { skillAt, ownNode, pluginNode, projectFolders, placeIn, json, real, dirs, CODEX_OWN, CODEX_ACCOUNT } = require('./explorer');

const MAX_DEPTH = 6, MAX_FOLDERS = 2000;   // how far down one skills folder Codex looks, and in how many (its limit of 20,000 names there isn't kept here)
const MANIFESTS = ['.codex-plugin', '.claude-plugin', '.cursor-plugin'];
const MADE = path.join('.codex-plugin', 'migrated-command-skills');   // the commands Codex made skills of, in a plugin
const ACCOUNT_MARK = '.codex-remote-plugin-install.json';   // in the cache, beside the version of one of the account's

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };

/**
 * The folders with a SKILL.md, a file and no link, under a skills folder: itself, and down to MAX_DEPTH; no hidden one. Level
 * by level and by name (as readdir gives them), as Codex goes, so past MAX_FOLDERS the same ones are left out (a skill's big
 * node_modules).
 */
function skillFolders(root, links) {
  const out = [], queue = [[root, 0]], seen = new Set([real(root)]);
  for (const [d, depth] of queue) {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { continue; }
    if (ents.some((e) => e.name === 'SKILL.md' && e.isFile())) out.push(d);
    if (depth === MAX_DEPTH) continue;
    for (const e of ents) {
      const at = path.join(d, e.name);
      if (e.name.startsWith('.') || !(links ? isDir(at) : e.isDirectory())) continue;
      const id = real(at);
      if (!seen.has(id) && seen.size < MAX_FOLDERS) { seen.add(id); queue.push([at, depth + 1]); }
    }
  }
  return out;
}

/** A plugin's manifest, the first of its kinds that is there: its name (its folder's where it gives none) and its skills. Null for none, or one that can't be read, as Codex can't one whose name is no text. */
function manifest(root) {
  const { name = '', skills } = json(MANIFESTS.map((m) => path.join(root, m, 'plugin.json')).find((f) => fs.existsSync(f))) || { name: null };
  return typeof name === 'string' ? { name: name.trim() ? name : path.basename(root), skills } : null;
}
/** The name of the plugin a folder is in, '' for none: Codex goes by the nearest manifest, its own or one above it. */
function pluginOf(d) { const m = manifest(d), up = path.dirname(d); return m ? m.name : up === d ? '' : pluginOf(up); }

/** A plugin's skills folders: those its manifest names, all of them text, each from ./ and inside the plugin, else skills/. */
function pluginRoots(root, skills) {
  const said = [].concat(skills), named = said.every((s) => typeof s === 'string') ? said.filter((s) => /^\.\/[^/]/.test(s) && !s.split('/').includes('..')) : [];
  return (named.length ? named : ['skills']).map((s) => path.join(root, s));
}

/**
 * Where in the cache the version Codex runs of a plugin is: `local` where there is one, else the highest, by its numbers
 * (Codex puts a pre-release before its release, and two that aren't both of three numbers in plain order of text); `base`
 * itself, where no manifest is, for none.
 */
function installed(base) {
  const all = dirs(base).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return path.join(base, all.includes('local') ? 'local' : all.at(-1) || '');
}

const KEY = `(?:"[^"]*"|'[^']*'|[\\w-]+)`, KEYS = `${KEY}(?:\\s*\\.\\s*${KEY})*`;
const HEAD = new RegExp(`^\\s*\\[\\[?\\s*(${KEYS})\\s*\\]`), PAIR = new RegExp(`^\\s*(${KEYS})\\s*=\\s*("(?:[^"\\\\]|\\\\.)*"|'[^']*'|true|false)`);
const keysOf = (s) => s.match(new RegExp(KEY, 'g')).map((k) => k.replace(/^(["'])(.*)\1$/, '$2'));
const valueOf = (s) => { if (s[0] === "'") return s.slice(1, -1); try { return JSON.parse(s); } catch (_) { return s; } };

/** What config.toml says of skills: its plugins, each on or off; the rules on single skills, in their order; all built-in ones, and all plugins, on or off. */
function settings(file) {
  const out = { plugins: new Map(), rules: [], bundled: true, usePlugins: true };
  let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch (_) { /* none: as Codex starts with */ }
  let table = [], rule = null;
  for (const line of text.replace(/("""|''')[\s\S]*?\1/g, '""').split('\n')) {   // words over several lines aren't settings
    const head = HEAD.exec(line), pair = PAIR.exec(line);
    if (head) { table = keysOf(head[1]); rule = table.join('.') === 'skills.config' ? {} : null; if (rule) out.rules.push(rule); }
    const at = pair ? [...table, ...keysOf(pair[1])] : table, key = at.join('.');
    if (at[0] === 'plugins' && at[1] && !out.plugins.has(at[1])) out.plugins.set(at[1], true);   // one with no `enabled` is on
    if (!pair) continue;
    const v = valueOf(pair[2]);
    if (at[0] === 'plugins' && at[2] === 'enabled') out.plugins.set(at[1], v);
    else if (key === 'skills.bundled.enabled') out.bundled = v;
    else if (key === 'features.plugins') out.usePlugins = v;
    else if (rule) rule[at[2]] = v;
  }
  return out;
}

/**
 * Every skill Codex loads for a folder, as explorer.js's listSkills gives Claude's: the user's, those built into Codex, the
 * computer's, each plugin's, the ChatGPT account's plugins' together, then the project's. An installed skill pack is
 * listed though config.toml turns it off, as for Claude. Null where there is no Codex on this computer.
 */
function listCodexSkills({ dir, home = os.homedir(), codexHome = process.env.CODEX_HOME || path.join(home, '.codex'), system = '/etc/codex' } = {}) {
  if (!fs.existsSync(codexHome)) return null;
  const conf = settings(path.join(codexHome, 'config.toml'));
  // the skills in one folder of them: under `node`, of the plugin `ns`; else under the plugin each is really in, if any
  const inside = (root, source, { ns, node, links = true } = {}) => skillFolders(root, links).map((d) => {
    const plugin = node ? ns : pluginOf(real(d)), at = node || (plugin && pluginNode(plugin));
    return skillAt(d, at ? at.group : source, plugin, at);
  }).filter((x) => x.description);
  // a plugin's, from its folder in the cache: its own, and of the commands made skills those it has no skill for
  const plugin = (base, nodeOf) => {
    const root = installed(base), m = manifest(root); if (!m) return [];
    const from = (r) => inside(r, '', { ns: m.name, node: nodeOf(m.name) }), own = pluginRoots(root, m.skills).flatMap(from);
    return [...own, ...from(path.join(root, MADE)).filter((x) => !own.some((y) => y.name === x.name))];
  };
  const cache = path.join(codexHome, 'plugins', 'cache'), all = [];
  all.push(...[path.join(codexHome, 'skills'), path.join(home, '.agents', 'skills')].flatMap((r) => inside(r, 'yours')).map(ownNode));
  if (conf.bundled) all.push(...inside(path.join(codexHome, 'skills', '.system'), '', { node: { group: CODEX_OWN }, links: false }));
  all.push(...inside(path.join(system, 'skills'), 'this computer'));
  if (conf.usePlugins) {
    const account = (base) => fs.existsSync(path.join(base, ACCOUNT_MARK));
    for (const [id, on] of conf.plugins) {
      const [name, market = ''] = id.split('@'), base = path.join(cache, market, name), node = (n) => pluginNode(n, id, 'codex');
      if ((on || node(name).pack) && !account(base)) all.push(...plugin(base, node));
    }
    for (const base of dirs(cache).flatMap((m) => dirs(path.join(cache, m)).map((n) => path.join(cache, m, n))).filter(account)) {
      all.push(...plugin(base, () => ({ group: CODEX_ACCOUNT })).map((x) => ({ ...x, source: 'ChatGPT' })));
    }
  }
  for (const d of dir ? projectFolders(dir) : []) all.push(...['.codex', '.agents'].flatMap((dot) => inside(path.join(d, dot, 'skills'), placeIn(d, dir))));
  // each real SKILL.md once, less those a [[skills.config]] rule turns off, by its whole name or its file: the last that fits
  const rules = conf.rules.map((r) => ({ ...r, file: r.path && real(path.resolve(codexHome, r.path.replace(/^~(?=\/)/, home))) })).filter((r) => !r.name !== !r.path), seen = new Set();
  return all.filter((x) => {
    const file = real(x.file), last = rules.findLast((r) => (r.path ? r.file === file : r.name === x.name));
    return !seen.has(file) && !!seen.add(file) && (!last || last.enabled);
  });
}

module.exports = { listCodexSkills };
