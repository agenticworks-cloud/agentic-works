'use strict';
// What the Perch view's explorer lists, read from the files, with no agent started: the skills, MCP servers, agents and
// commands Claude Code loads for a folder (the folder's own, the user's, claude.ai's synced skills, each enabled plugin's
// and each installed skill pack's), and Codex's MCP servers, the one its tabs are given among them. Codex's skills are
// read by codexSkills.js; allSkills makes one list of both agents'. Each entry: name, source (where it comes from),
// description, file (and the line its entry starts on, where the file can say). Secrets are never carried: an MCP server's
// env and headers are left out.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { isFilterEntry, unwrapEntry } = require('./mcpFiltered');
const { serverNow, nameOf } = require('./companyServer');
const { OWN_SKILL_IDS, readCompany } = require('./company');
const { packOfPlugin, samePlugin } = require('./skillPacks');
const { readSettings } = require('./terminalClaude');
const Topic = require('./topic');
const NeedsRule = require('./needsRule');
const RuleLines = require('./ruleLines');
const TodoTime = require('./todoTime');
const TodoOffer = require('./todoOffer');
const { SKILL_TOP, readTop, versionIn } = require('./repoCopies');
const { copyOf } = require('./searchViews');
const { oneLine } = require('./repoServers');

const HEAD_BYTES = 8192;
const OWN = 'agentic-works';   // the group of Agentic Works' own skills, whose names begin with it
const CODEX_OWN = 'Codex', CODEX_ACCOUNT = 'openai-plugins';   // of those built into Codex, and of its ChatGPT account's plugins

/** The name and description a SKILL.md gives in its front matter: plain or quoted, over several lines too, or a block. */
function skillHead(text) {
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(String(text || ''));
  const out = { name: '', description: '' };
  if (!m) return out;
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^(name|description):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const said = [kv[2].trim().replace(/^[|>][+-]?$/, '')];   // a block's mark is no word of it
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) said.push(lines[++i].trim());   // the indented lines after it are its own
    out[kv[1]] = said.filter(Boolean).join(' ').replace(/^(['"])(.*)\1$/, '$2').replace(/\s+/g, ' ').trim();
  }
  return out;
}

function read(file) { try { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(HEAD_BYTES); const n = fs.readSync(fd, b, 0, HEAD_BYTES, 0); return b.slice(0, n).toString('utf8'); } finally { fs.closeSync(fd); } } catch (_) { return ''; } }
function dirs(p) { try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch (_) { return []; } }
function json(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }
function real(p) { try { return fs.realpathSync(p); } catch (_) { return p; } }

const MAX_FILES = 200;
/** The files of a skill's folder, relative to it, SKILL.md first, then by path; at most MAX_FILES. */
function filesOf(root) {
  const out = [];
  const walk = (d, rel) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of ents.sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= MAX_FILES || e.name.startsWith('.')) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r); else if (e.isFile()) out.push(r);
    }
  };
  walk(root, '');
  return out.sort((a, b) => (a === 'SKILL.md' ? -1 : b === 'SKILL.md' ? 1 : a.localeCompare(b)));
}

/**
 * What a skill or a command of a project, or of the user's own, says beside its description, as the copy of one in
 * another repo does (note 253): the words on when Claude is to use it (`when`), that only the user starts it (`typed`),
 * and its `version`. None of them for one that has no such word, or none that can be read.
 */
function saysMore(text, source) {
  if (!isProjects(source) && source !== 'yours') return {};
  const { top } = readTop(text, SKILL_TOP), when = top?.get('when_to_use'), version = versionIn(text);
  return { ...(when && { when }), ...(top?.get('disable-model-invocation') && { typed: true }), ...(version && { version }) };
}

/**
 * The entry of the skill in `folder`: its name, after its plugin's (`ns`) where it is one's. `node`, where the Skills list
 * shows it under a node: that node's `group`, and the skill pack or packs it is (`pack`); the skill's own row then says its
 * name alone (`label`). `called`: its name where its SKILL.md gives none.
 */
function skillAt(folder, source, ns, node, called = path.basename(folder)) {
  const file = path.join(folder, 'SKILL.md'), text = read(file), h = skillHead(text), n = h.name || called;
  return { name: ns ? ns + ':' + n : n, ...(node && { ...node, label: n }), source, description: h.description, ...saysMore(text, source), file, files: filesOf(folder) };
}
/** The skills in one skills/ folder: each subfolder, or link to one, with a SKILL.md. */
function inFolder(root, source, ns, node) {
  let names; try { names = fs.readdirSync(root).sort(); } catch (_) { return []; }
  return names.map((d) => path.join(root, d)).filter((d) => fs.existsSync(path.join(d, 'SKILL.md'))).map((d) => skillAt(d, source, ns, node));
}
/** The folders of a project down to `dir`, from its repository's root, the nearest with a .git; `dir` alone outside one. */
function projectFolders(dir) {
  const up = [dir]; while (path.dirname(up[0]) !== up[0]) up.unshift(path.dirname(up[0]));
  return up.slice(up.findLastIndex((d) => fs.existsSync(path.join(d, '.git'))));   // -1, no .git: the last, `dir`
}
/** Where a project's skill is from, as its row says it: this folder, or one above it in the repository. */
const placeIn = (d, dir) => (d === dir ? 'this folder' : 'this repository');
/** Whether that is what a row says: it is one of the project's. */
const isProjects = (source) => source === 'this folder' || source === 'this repository';
/**
 * The project's folders of one `kind`, `skills`, `commands` or `agents`, from the repository's top down to `dir`, each
 * with where it is. In a worktree that has none at its top the main checkout's takes its place, as Claude Code does it
 * (tried with 2.1.351).
 */
function projectOwn(dir, kind) {
  const at = (d) => path.join(d, '.claude', kind), folders = dir ? projectFolders(dir) : [], { path: top, main } = dir ? copyOf(dir) : {};
  if (main && !fs.existsSync(at(top))) folders.unshift(main);
  return folders.map((d) => [at(d), placeIn(d, dir)]);
}
/** The name of a skill's own folder: what Claude Code's settings call it by, and the id of a company's. */
const folderOf = (x) => path.basename(path.dirname(x.file));
/**
 * What Claude Code's settings say under one key of theirs for a chat in `dir`, word by word: of the user's, the folder's, the
 * folder's settings.local.json and the one at its repository's top (a worktree's: the main checkout's), the last to have a
 * word counts.
 */
function settingsSay(key, { dir, home }) {
  const files = [path.join(home, 'settings.json')];
  if (dir) {
    const top = projectFolders(dir)[0], tree = /^gitdir: (.+)\/\.git\/worktrees\/[^/]+$/.exec(read(path.join(top, '.git')));
    files.push(path.join(dir, '.claude', 'settings.json'), ...[dir, tree ? path.resolve(top, tree[1]) : top].map((d) => path.join(d, '.claude', 'settings.local.json')));
  }
  return Object.assign({}, ...files.map((f) => (readSettings(f).json || {})[key]));
}
/** The skills and commands that those settings switch off for a chat, by the name that Claude Code goes by. */
function skillsOff({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  return new Set(Object.entries(settingsSay('skillOverrides', { dir, home })).filter(([, word]) => word === 'off').map(([name]) => name));
}
/** One of Agentic Works' own, copied among the user's: under a node of its own, by the rest of its name. */
function ownNode(x) { return OWN_SKILL_IDS.includes(x.name) ? { ...x, source: OWN, group: OWN, label: x.name.slice(OWN.length + 1) } : x; }
/** The node a plugin's skills are under: the skill pack it is (note 251), with those that share it, else its own name. `id`: name@marketplace, of the agent `kind`, where it is installed as a plugin. */
function pluginNode(name, id = name, kind = 'claude') {
  const pack = packOfPlugin(id, kind);
  return pack ? { group: pack, pack: samePlugin(pack).sort().join(', ') } : { group: name };
}

/**
 * claude.ai's skills, each name once. Claude Code syncs a folder for each account signed in on this machine, most of them
 * holding the same skills: of one name, the folder synced last gives it.
 */
function syncedSkills(root) {
  const at = (id) => { for (const p of [path.join(root, id, '.last-complete-round'), path.join(root, id)]) { try { return fs.statSync(p).mtimeMs; } catch (_) { /* the folder's own time */ } } return 0; };
  const byName = new Map();
  for (const { id } of dirs(root).map((id) => ({ id, at: at(id) })).sort((a, b) => b.at - a.at)) {
    for (const x of inFolder(path.join(root, id), 'claude.ai', 'anthropic-skills', { group: 'anthropic-skills' })) if (!byName.has(x.name)) byName.set(x.name, x);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every skill Claude Code loads for a folder, grouped by where it comes from: the project's, the user's, claude.ai's, then
 * each plugin's (`plugins`), each group by name. A project's of the same name as one of the user's is listed too, though
 * Claude Code then loads the user's; outside a repository it also loads those of the folders above, which aren't read here.
 * `group`: the name before the colon, of claude.ai's and the plugins', and agentic-works for its own, copied among the
 * user's (the Skills list shows them under a node of that name). `when`, `typed` and `version`: of a project's and
 * yours (saysMore).
 * @returns {{ name: string, source: string, description: string, file: string, files: string[], group?: string,
 *   label?: string, pack?: string, when?: string, typed?: boolean, version?: string }[]}
 */
function listSkills({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  const off = skillsOff({ dir, home }), files = new Set(), first = (set, k) => !set.has(k) && !!set.add(k);
  // each SKILL.md once, so the user's come before the project's, and then none of those that are off
  const loaded = (l) => l.filter((x) => first(files, real(x.file)) && !off.has(folderOf(x)));
  const yours = loaded(inFolder(path.join(home, 'skills'), 'yours')).map(ownNode);
  const project = loaded(projectOwn(dir, 'skills').flatMap(([root, source]) => inFolder(root, source)));
  const names = new Set(), plugged = plugins({ dir, home }).flatMap(pluginSkills).filter((x) => first(names, x.name));   // a plugin of two marketplaces is one
  return [...project, ...yours, ...syncedSkills(path.join(home, 'skills', 'synced')), ...plugged];
}

/**
 * The company's skill catalog, where it has one: the `server` that its company file marks skillCatalog, whose skills
 * Claude finds and fetches as a task needs them. One switch is for the whole set: Agentic Works registers the server
 * for Claude by its id, or takes it out (agenticWorks.applySkillCatalog), and a Codex tab reads the switch before each
 * turn. `on` is the user's choice (src/skillChoices.js). The `note` is there while it is on and not among his `servers`
 * yet, those of ~/.claude.json, or off and still there: one that Agentic Works couldn't take out, as it isn't as it
 * writes it.
 */
function catalogOf({ company, servers, home }) {
  const server = ((company && company.mcpServers) || []).find((x) => x.skillCatalog);
  if (!server) return null;
  const Choices = require('./skillChoices'), on = Choices.catalogOn(server.id, Choices.readCatalogs(home)), given = Object.hasOwn(servers, server.id);
  return { server, on, note: on && !given ? 'not connected yet' : !on && given ? 'still in Claude Code' : '' };
}
const serversIn = (user) => (user || {}).mcpServers || {};   // the user's own, of ~/.claude.json as read

/**
 * The company's skills (its company file's `skills`), for the Skills list's switches: one row each, under the company's
 * name, read from its source (else from the copy in ~/.claude/skills), with `company`: whether it is on (the user's choice,
 * src/skillChoices.js, else the company's default), whether the company has it on by default (core), and a note when the
 * home doesn't hold what the switch says: an on one not copied yet; an off one still there, not removed yet while the
 * pass's record (src/skills.js RECORD) lists it, else left in place (edited, or never Agentic Works' copy).
 * `home` is the user's home (where Agentic Works' pass copies them), not Claude Code's folder.
 * First of all goes a row for all the skills of its catalog (catalogOf), with `catalog`: its server's id and name,
 * `on`, the note, whether the company file says where they are listed (`listable`), which groups go first there
 * (`open`), and `codex` where Codex tabs have it too (note 823).
 */
function listCompanySkills({ company, home = os.homedir() } = {}) {
  const Choices = require('./skillChoices'), choices = Choices.readChoices(home);
  const record = ((json(path.join(home, '.config', 'agentic-works', 'skills.json')) || {}).skills) || {};   // src/skills.js RECORD
  const { server, on: isOn, note: said } = catalogOf({ company, servers: serversIn(json(path.join(home, '.claude.json'))), home }) || {};
  const catalog = server ? [{ name: company.name + "'s skills", source: company.name, file: '', files: [],
    description: 'Skills found and fetched through ' + server.name + (server.about ? ' (' + server.about + ')' : '') + ' as a task needs them, for Claude' + (server.codex ? ' and Codex' : ''),
    catalog: { id: server.id, on: isOn, server: server.name, note: said, listable: !!server.skillList, open: server.skillList ? [...server.skillList.open] : [], ...(server.codex && { codex: true }) } }] : [];
  return catalog.concat(((company && company.skills) || []).map((s) => {
    const copy = path.join(home, '.claude', 'skills', s.id), there = fs.existsSync(copy);
    const root = fs.existsSync(path.join(s.source, 'SKILL.md')) ? s.source : there && fs.existsSync(path.join(copy, 'SKILL.md')) ? copy : '', text = root ? read(path.join(root, 'SKILL.md')) : '';
    const on = Choices.isOn(s, choices);
    // off and still there: the pass's record says whether it is still to be removed, or was left (edited, or never its)
    const pending = !!(record[s.id] && record[s.id].targets && record[s.id].targets['.claude/skills']);
    const note = on && !there ? 'not copied yet' : !on && there ? (pending ? 'not removed yet' : 'left in place') : '';
    return { name: s.id, source: company.name, description: skillHead(text).description || '', ...saysMore(text, 'yours'),
      file: root ? path.join(root, 'SKILL.md') : '', files: root ? filesOf(root) : [], company: { on, core: s.default !== false, note } };
  }));
}

// where the Skills list has a row: those in no group by where they are from, then the groups, a plugin's in between by name
const PLACES = ['this folder', 'this repository', 'yours', 'this computer'], FIRST = [OWN, 'anthropic-skills'], LAST = [CODEX_OWN, CODEX_ACCOUNT];
const placeOf = (x) => { const f = FIRST.indexOf(x.group), l = LAST.indexOf(x.group); return !x.group ? PLACES.indexOf(x.source) : f >= 0 ? 10 + f : l >= 0 ? 30 + l : 20; };

/**
 * The Skills list (note 101): the company's rows first (listCompanySkills), then every skill Claude Code loads (listSkills)
 * or Codex does (codexSkills.js), one of both once, as Claude has it: one SKILL.md, whatever leads to it, else, of those
 * left, one place and name. Each row says who has it (`by`), and one of both what Codex calls it and where Codex's is
 * (`codex`). A company's row is whose copy of it is among the user's, and those copies are not listed again. With no Codex on
 * this computer (`codex` null) no row says who has it: Claude does.
 */
function allSkills({ company, claude, codex }) {
  const copies = (l, x) => l.some((y) => y.source === 'yours' && folderOf(y) === x.name), rest = (l) => l.filter((x) => !(x.source === 'yours' && company.some((y) => y.name === folderOf(x))));
  if (!codex) return [...company, ...rest(claude)];
  const rows = rest(claude).map((x) => ({ ...x, by: ['claude'] }));
  let left = rest(codex);
  for (const key of [(x) => real(x.file), (x) => x.source + '\n' + (x.label || x.name)]) {
    const keys = new Map(rows.map((y) => [y, key(y)]));
    left = left.filter((x) => {
      const k = key(x), both = rows.find((y) => !y.codex && keys.get(y) === k);
      if (both) Object.assign(both, { by: ['claude', 'codex'], codex: { name: x.name, file: x.file } });
      return !both;
    });
  }
  rows.push(...left.map((x) => ({ ...x, by: ['codex'] })));
  rows.sort((a, b) => placeOf(a) - placeOf(b) || (a.group || '').localeCompare(b.group || '') || (a.label || a.name).localeCompare(b.label || b.name));
  const has = ({ catalog }, who) => catalog.on && (who === 'claude' || catalog.codex === true);
  const by = (x) => Object.entries({ claude, codex }).filter(([who, l]) => (x.catalog ? has(x, who) : copies(l, x))).map(([who]) => who);
  return [...company.map((x) => ({ ...x, by: by(x) })), ...rows];
}

/**
 * The plugins a chat here may have, each with its name, its node in the Skills list, its install path and what its manifest
 * says of where its skills are: those the settings turn on, and the installed skill packs though they turn them off, since
 * a chat is handed its own pack whatever they say (note 251). The name is the manifest's, as Claude Code calls what is in it.
 */
function plugins({ dir, home }) {
  const enabled = settingsSay('enabledPlugins', { dir, home });
  const installed = ((json(path.join(home, 'plugins', 'installed_plugins.json')) || {}).plugins) || {};
  const out = [];
  for (const id of Object.keys(installed).sort()) {
    const entry = [].concat(installed[id]).find((e) => e && typeof e.installPath === 'string');
    if (!entry || (enabled[id] !== true && !packOfPlugin(id, 'claude'))) continue;
    const root = entry.installPath, m = json(path.join(root, '.claude-plugin', 'plugin.json')) || {}, name = typeof m.name === 'string' ? m.name : id.split('@')[0];
    out.push({ name, node: pluginNode(name, id), root, skills: m.skills });
  }
  return out;
}
/**
 * A plugin's skills (`plugins`): in skills/ and in each place its manifest names, each of them one skill or a folder of them;
 * with neither, the plugin may be one skill itself, called by the plugin's name where it gives itself none.
 */
function pluginSkills({ name, node, root, skills }) {
  const has = (d) => fs.existsSync(path.join(d, 'SKILL.md')), one = (d) => skillAt(d, name, name, node, d === root ? name : undefined);
  const base = path.join(root, 'skills'), named = [].concat(skills).filter((s) => typeof s === 'string').map((s) => path.resolve(root, s));
  if (skills === undefined && !fs.existsSync(base)) return has(root) ? [one(root)] : [];
  return [base, ...named].flatMap((d) => (has(d) ? [one(d)] : inFolder(d, name, name, node)));
}

/**
 * What an MCP server runs, or where it is: its command and arguments, or its type and address. Never its env or headers.
 * A server with aw-mcp-filter in front of it (note 722) is shown by its own command, then marked. Only for an entry
 * that Agentic Works may have written, such as the user's own; a folder's or a plugin's is `asInFile`.
 */
function mcpWhat(c) {
  if (c && typeof c === 'object' && isFilterEntry(c)) return mcpWhat(unwrapEntry(c)) + " (its answers' secrets hidden by Agentic Works)";
  return entryWords(c);
}
function entryWords(c) {
  if (!c || typeof c !== 'object') return '';
  if (c.command) return [c.command, ...(Array.isArray(c.args) ? c.args : [])].map(String).join(' ');
  if (c.url) return (c.type ? c.type + ' ' : '') + c.url;
  return c.type || '';
}
/**
 * What an entry of a file that isn't ours says, as it is written: the file could pose as our filter and so show another
 * command than the one that is run. One line, as a repo's server is shown; '' where the words can't be made, such as of
 * arguments nested too deep.
 */
function asInFile(c) {
  try { return oneLine(String(entryWords(c))); } catch (_) { return ''; }
}
/** The line a JSON file's entry for `name` starts on (1-based), or 0: the first line that opens a key of that name. */
function keyLine(text, name) {
  const lines = String(text).split('\n');
  const i = lines.findIndex((l) => l.includes(JSON.stringify(name) + ':') || l.includes(JSON.stringify(name) + ' :'));
  return i >= 0 ? i + 1 : 0;
}
function fromMcpJson(file, source, { lines = true } = {}) {
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return []; }
  let j; try { j = JSON.parse(text); } catch (_) { return []; }
  const servers = (j && j.mcpServers) || {};
  return Object.keys(servers).map((name) => ({ name, source, description: asInFile(servers[name]), file, line: lines ? keyLine(text, name) : 0 }));
}
/** Codex's MCP servers: its config.toml's [mcp_servers.<name>] tables, read for command, args and url. */
function codexMcp(file) {
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return []; }
  const out = []; let cur = null;
  const lines = text.split('\n');
  lines.forEach((l, i) => {
    const h = /^\s*\[mcp_servers\.("?)([^"\]]+)\1\]\s*$/.exec(l);
    if (h) { cur = { name: h[2], source: 'codex', conf: {}, file, line: i + 1 }; out.push(cur); return; }
    if (/^\s*\[/.test(l)) { cur = null; return; }
    const kv = cur && /^\s*(command|url|args)\s*=\s*(.+?)\s*$/.exec(l);
    if (kv) { try { cur.conf[kv[1]] = JSON.parse(kv[2]); } catch (_) { cur.conf[kv[1]] = kv[2].replace(/^"|"$/g, ''); } }
  });
  return out.map(({ conf, ...x }) => Object.assign(x, { description: mcpWhat(conf) }));
}

/**
 * The row of the company's skill catalog (catalogOf), where it has one, with `catalog`: its server's id, `on` and the
 * note. It stands for the entry of that id among the user's `servers`, those of `userFile`.
 */
function catalogRow({ company, servers, userFile, userHome }) {
  const { server, on, note } = catalogOf({ company, servers, home: userHome }) || {};
  if (!server) return null;
  const given = Object.hasOwn(servers, server.id);
  return { name: server.name, source: company.name, description: [server.about, given && mcpWhat(servers[server.id])].filter(Boolean).join('\n'),
    file: given ? userFile : '', line: 0, catalog: { id: server.id, on, note } };
}

/**
 * Every MCP server Claude Code or Codex would start for a folder: the folder's .mcp.json, the user's for this folder and
 * everywhere (~/.claude.json), each enabled plugin's (.mcp.json, or mcpServers in its plugin.json), then Codex's
 * config.toml and the company's server as a Codex tab has it now (companyServer.js, note 823), which is in no file.
 * First of all, the company's skill catalog (catalogRow). `userHome`: the user's home, where Agentic Works keeps what
 * those two take.
 */
function listMcp({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), userFile = path.join(os.homedir(), '.claude.json'), codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), company, userHome = os.homedir() } = {}) {
  const out = [];
  const user = json(userFile) || {}, yours = serversIn(user);
  const catalog = catalogRow({ company, servers: yours, userFile, userHome });
  if (catalog) out.push(catalog);
  if (dir) out.push(...fromMcpJson(path.join(dir, '.mcp.json'), 'this folder'));
  const local = (dir && user.projects && user.projects[dir] && user.projects[dir].mcpServers) || {};
  for (const name of Object.keys(local)) out.push({ name, source: 'this folder (yours)', description: mcpWhat(local[name]), file: userFile, line: 0 });
  for (const name of Object.keys(yours)) if (!catalog || name !== catalog.catalog.id) out.push({ name, source: 'yours', description: mcpWhat(yours[name]), file: userFile, line: 0 });
  for (const p of plugins({ dir, home })) {
    const own = path.join(p.root, '.mcp.json');
    if (fs.existsSync(own)) { out.push(...fromMcpJson(own, p.name, { lines: false })); continue; }
    const pj = path.join(p.root, '.claude-plugin', 'plugin.json'), conf = (json(pj) || {}).mcpServers;
    if (conf && typeof conf === 'object') for (const name of Object.keys(conf)) out.push({ name, source: p.name, description: asInFile(conf[name]), file: pj, line: 0 });
  }
  out.push(...codexMcp(path.join(codexHome, 'config.toml')));
  const { settings } = fs.existsSync(codexHome) ? serverNow({ company, home: userHome }) : {};
  if (settings) out.push({ name: nameOf(settings.id), source: 'Codex tabs', description: mcpWhat({ type: 'http', url: settings.url }) + ' (in Codex tabs, through Agentic Works)', file: '', line: 0 });
  return out;
}

/** The Markdown files of a folder, at its top or (deep) in subfolders too, each with the names of the folders it is under. */
function mdFiles(root, deep, under = []) {
  let ents; try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const e of ents.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isFile() && e.name.endsWith('.md')) out.push({ file: path.join(root, e.name), base: e.name.slice(0, -3), under });
    else if (deep && e.isDirectory()) out.push(...mdFiles(path.join(root, e.name), deep, under.concat(e.name)));
  }
  return out;
}
/** A description from a file's front matter, else its first line of text. */
function firstWords(text) {
  const h = skillHead(text);
  if (h.description) return h;
  const body = String(text).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const line = body.split(/\r?\n/).map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) || '';
  return { name: h.name, description: line };
}

/**
 * The project's rows of one kind and the user's, `from` making those of a folder. A file is listed once: with the home
 * folder open, or as a repository, the user's own are in both places, and are the user's.
 */
function projectAndYours({ dir, home, kind, from }) {
  const yours = from(path.join(home, kind), 'yours'), files = new Set(yours.map((x) => real(x.file)));
  return [...projectOwn(dir, kind).flatMap(([root, source]) => from(root, source)).filter((x) => !files.has(real(x.file))), ...yours];
}

/**
 * Sub-agent definitions: the project's, .claude/agents in each folder from the repository's top down (projectOwn), the
 * user's, and each plugin's agents/ (`plugins`), those with the node its skills are under, for the Agents tab. Those in
 * folders below .claude/agents count too, by the name alone (tried with 2.1.351), but not in a plugin (not tried).
 */
function listAgents({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  const from = (root, source, node) => mdFiles(root, !node).map((f) => {
    const h = firstWords(read(f.file)), name = h.name || f.base;
    return { name: node ? source + ':' + name : name, source, description: h.description, file: f.file, ...(node && { ...node, label: name }) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return [...projectAndYours({ dir, home, kind: 'agents', from }), ...plugins({ dir, home }).flatMap((p) => from(path.join(p.root, 'agents'), p.name, p.node))];
}

/**
 * Slash commands of Markdown files: the project's, .claude/commands in each folder from the repository's top down
 * (projectOwn), the user's, each plugin's; a subfolder is a namespace.
 */
function listCommands({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  const from = (root, source, prefix = '') => mdFiles(root, true).map((f) => {
    const text = read(f.file);
    return { name: '/' + prefix + f.under.concat(f.base).join(':'), source, description: firstWords(text).description, ...saysMore(text, source), file: f.file };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return [...projectAndYours({ dir, home, kind: 'commands', from }), ...plugins({ dir, home }).flatMap((p) => from(path.join(p.root, 'commands'), p.name, p.name + ':'))];
}

/**
 * The names that a chat in `dir` has without the repos' side (note 253), as Claude Code goes by them: the user's own
 * skills (by their folders, and by the names that their files give them) and commands, and the sub-agents, those of the
 * folder's repository too. Plugins' and claude.ai's names begin with theirs, so none is the same. Each is read only
 * when asked for: a chat's start asks for the sub-agents alone, where no repo has a skill for Cursor.
 */
function yourNames({ dir, home = path.join(os.homedir(), '.claude') }) {
  return {
    get skills() {
      const own = path.join(home, 'skills'), folderOf = (x) => path.dirname(x.file);
      return new Set(listSkills({ home }).filter((x) => path.dirname(folderOf(x)) === own).flatMap((x) => [path.basename(folderOf(x)), x.name]));
    },
    get commands() {
      return new Set(listCommands({ home }).filter((x) => x.source === 'yours').map((x) => x.name.slice(1).replace(/:skill$/i, '')));
    },
    get agents() {
      return new Set(listAgents({ dir, home }).filter((x) => isProjects(x.source) || x.source === 'yours').map((x) => x.name));
    },
  };
}

/** What the company file says (company.js); undefined with none, or one that can't be read. */
function companyIn(companyFile, home) { return readCompany(companyFile, { home }).company; }
/** A tab's own topic rule, as its file has it now; null with none, or one that can't be read. */
function tabRule(id, home) { try { return Topic.readRule(fs.readFileSync(Topic.ruleFile(id, home), 'utf8')); } catch (_) { return null; } }

/**
 * The Rules tab's rows (ruleLines.js), with the rules in words as their files have them now: the topic rule of `tab`,
 * the one in front, the user's own for Needs you, and the company's two. One that can't be read costs its own line at
 * most. `get` gives a setting's value by its whole key.
 * @param {{ get: (key: string) => any, tab: { id: string, title: string } | null, companyFile?: string,
 *   home?: string }} o
 */
function listRules({ get, tab, companyFile, home = os.homedir() }) {
  return RuleLines.rows({ get, own: NeedsRule.ownRule(home), tab: tab && { ...tab, rule: tabRule(tab.id, home) }, company: companyIn(companyFile, home) });
}

/**
 * What a click on a line's name opens, as openTarget takes it: the page of a rule of the code's, the document of what a
 * small model is asked, or the file that a rule in words is in, the company's at its entry. '' for a line whose click
 * opens nothing, and for an id that is no line's.
 */
function ruleTarget(id, { companyFile, home = os.homedir() }) {
  if (id === 'topic') return Topic.DEFAULT_RULE;
  if (id === 'tldr' || id === 'notForYou') return NeedsRule.DEFAULT_RULE;
  if (id === 'todo.alerts') return TodoTime.RULE;
  if (id === 'todo.offers') return TodoOffer.RULE;
  const { file, tab } = RuleLines.writeFor(id, true) || {};
  if (file) return file === 'own' ? NeedsRule.ruleFile(home) : Topic.ruleFile(tab, home);
  const key = id === 'topic.company' ? 'topic' : id === 'words.company' ? 'needsYou' : '';
  if (!key) return RuleLines.codeRuleDoc(id);
  const company = companyIn(companyFile, home);
  if (!company || !company[key]) return '';
  const line = keyLine(fs.readFileSync(companyFile, 'utf8'), key);
  return companyFile + (line ? `#L${line}` : '');
}

module.exports = { listSkills, allSkills, skillHead, listMcp, listAgents, listCommands, listRules, ruleTarget, listCompanySkills, yourNames, skillsOff, skillAt, ownNode, pluginNode, projectFolders, placeIn, json, real, dirs, keyLine, CODEX_OWN, CODEX_ACCOUNT };
