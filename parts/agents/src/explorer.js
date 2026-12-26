'use strict';
// What the Perch view's explorer lists, read from the files, with no agent started: the skills, MCP servers, agents and
// commands Claude Code loads for a folder (the folder's own, the user's, claude.ai's synced skills, each enabled plugin's),
// and Codex's MCP servers. Each entry: name, source (where it comes from), description, file (and the line its entry starts
// on, where the file can say). Secrets are never carried: an MCP server's env and headers are left out.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { isFilterEntry, unwrapEntry } = require('./mcpFiltered');
const { OWN_SKILL_IDS } = require('./company');
const { readSettings } = require('./terminalClaude');

const HEAD_BYTES = 8192;
const OWN = 'agentic-works';   // the group of Agentic Works' own skills, whose names begin with it

/** The name and description a SKILL.md gives in its front matter: plain, quoted, or a folded or literal block. */
function skillHead(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || ''));
  const out = { name: '', description: '' };
  if (!m) return out;
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^(name|description):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    let v = kv[2].trim();
    if (/^[|>][+-]?$/.test(v)) {   // a block: the indented lines after it
      const block = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) block.push(lines[++i].trim());
      v = block.filter(Boolean).join(' ');
    }
    out[kv[1]] = v.replace(/^(['"])(.*)\1$/, '$2').replace(/\s+/g, ' ').trim();
  }
  return out;
}

function read(file) { try { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(HEAD_BYTES); const n = fs.readSync(fd, b, 0, HEAD_BYTES, 0); return b.slice(0, n).toString('utf8'); } finally { fs.closeSync(fd); } } catch (_) { return ''; } }
function dirs(p) { try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch (_) { return []; } }
function json(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }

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

/** The skills in one skills/ folder: each subfolder with a SKILL.md, named `group`:name where they have a group. */
function inFolder(root, source, group = '') {
  const out = [];
  for (const d of dirs(root)) {
    const file = path.join(root, d, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const h = skillHead(read(file));
    out.push({ name: (group && group + ':') + (h.name || d), source, description: h.description, file, files: filesOf(path.join(root, d)), ...(group && { group }) });
  }
  return out;
}

/**
 * claude.ai's skills, each name once. Claude Code syncs a folder for each account signed in on this machine, most of them
 * holding the same skills: of one name, the folder synced last gives it.
 */
function syncedSkills(root) {
  const at = (id) => { for (const p of [path.join(root, id, '.last-complete-round'), path.join(root, id)]) { try { return fs.statSync(p).mtimeMs; } catch (_) { /* the folder's own time */ } } return 0; };
  const byName = new Map();
  for (const { id } of dirs(root).map((id) => ({ id, at: at(id) })).sort((a, b) => b.at - a.at)) {
    for (const x of inFolder(path.join(root, id), 'claude.ai', 'anthropic-skills')) if (!byName.has(x.name)) byName.set(x.name, x);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every skill Claude Code loads for a folder, grouped by where it comes from: the folder's, the user's, claude.ai's, then
 * each enabled plugin's, each group by name. `group`: the name before the colon, of claude.ai's and the plugins', and
 * agentic-works for its own, copied among the user's (the Skills list shows them under a node of that name).
 * @returns {{ name: string, source: string, description: string, file: string, group?: string }[]}
 */
function listSkills({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  const out = [];
  if (dir) out.push(...inFolder(path.join(dir, '.claude', 'skills'), 'this folder'));
  out.push(...inFolder(path.join(home, 'skills'), 'yours').map((x) => (OWN_SKILL_IDS.includes(x.name) ? { ...x, source: OWN, group: OWN } : x)));
  out.push(...syncedSkills(path.join(home, 'skills', 'synced')));
  for (const p of plugins(home)) out.push(...inFolder(path.join(p.root, 'skills'), p.name, p.name));
  return out;
}

/**
 * The company's skills (its company file's `skills`), for the Skills list's switches: one row each, under the company's
 * name, read from its source (else from the copy in ~/.claude/skills), with `company`: whether it is on (the user's choice,
 * src/skillChoices.js, else the company's default), whether the company has it on by default (core), and a note when the
 * home doesn't hold what the switch says: an on one not copied yet; an off one still there, not removed yet while the
 * pass's record (src/skills.js RECORD) lists it, else left in place (edited, or never Agentic Works' copy).
 * `home` is the user's home (where Agentic Works' pass copies them), not Claude Code's folder. A company skill catalog
 * (an MCP server marked skillCatalog) comes first, with `catalog`: its server's id and name, whether it is on, and a
 * note while on and not yet in ~/.claude.json, or off and an entry of that name still there.
 */
function listCompanySkills({ company, home = os.homedir() } = {}) {
  const Choices = require('./skillChoices'), choices = Choices.readChoices(home);
  const record = ((json(path.join(home, '.config', 'agentic-works', 'skills.json')) || {}).skills) || {};   // src/skills.js RECORD
  // the company's skill catalog (company.js skillCatalog), first: one switch for the whole set, which Agentic Works turns
  // into its MCP server registered for Claude or taken out (agenticWorks.applySkillCatalog); on and not in ~/.claude.json
  // yet, it says so
  const server = ((company && company.mcpServers) || []).find((x) => x.skillCatalog);
  const catalog = [];
  if (server) {
    const on = Choices.catalogOn(server.id, Choices.readCatalogs(home));
    const given = Object.prototype.hasOwnProperty.call(((json(path.join(home, '.claude.json')) || {}).mcpServers) || {}, server.id);
    // off with an entry of that name still there: one Agentic Works couldn't take out (not as it would write it)
    // the tree's node (note 101): listable when the company file says where its skills are listed (skillList), which
    // groups to show first and open
    catalog.push({ name: company.name + "'s skills", source: company.name,
      description: 'Skills found and fetched through ' + server.name + (server.about ? ' (' + server.about + ')' : '') + ' as a task needs them, for Claude',
      file: '', files: [], catalog: { id: server.id, on, server: server.name, note: on && !given ? 'not connected yet' : !on && given ? 'still in Claude Code' : '',
        listable: !!server.skillList, open: server.skillList ? [...server.skillList.open] : [] } });
  }
  return catalog.concat(((company && company.skills) || []).map((s) => {
    const copy = path.join(home, '.claude', 'skills', s.id), there = fs.existsSync(copy);
    const root = fs.existsSync(path.join(s.source, 'SKILL.md')) ? s.source : there && fs.existsSync(path.join(copy, 'SKILL.md')) ? copy : '';
    const on = Choices.isOn(s, choices);
    // off and still there: the pass's record says whether it is still to be removed, or was left (edited, or never its)
    const pending = !!(record[s.id] && record[s.id].targets && record[s.id].targets['.claude/skills']);
    const note = on && !there ? 'not copied yet' : !on && there ? (pending ? 'not removed yet' : 'left in place') : '';
    return { name: s.id, source: company.name, description: root ? (skillHead(read(path.join(root, 'SKILL.md'))).description || '') : '',
      file: root ? path.join(root, 'SKILL.md') : '', files: root ? filesOf(root) : [], company: { on, core: s.default !== false, note } };
  }));
}

/** The plugins settings.json turns on, each with its name and install path. */
function plugins(home) {
  const enabled = (readSettings(path.join(home, 'settings.json')).json || {}).enabledPlugins || {};
  const installed = ((json(path.join(home, 'plugins', 'installed_plugins.json')) || {}).plugins) || {};
  const out = [];
  for (const key of Object.keys(installed).sort()) {
    if (enabled[key] !== true) continue;
    const entry = [].concat(installed[key]).find((e) => e && e.installPath);
    if (entry) out.push({ name: key.split('@')[0], root: entry.installPath });
  }
  return out;
}

/**
 * What an MCP server runs, or where it is: its command and arguments, or its type and address. Never its env or headers.
 * A server with aw-mcp-filter in front of it (note 722) is shown by its own command, then marked.
 */
function mcpWhat(c) {
  if (!c || typeof c !== 'object') return '';
  if (isFilterEntry(c)) return mcpWhat(unwrapEntry(c)) + " (its answers' secrets hidden by Agentic Works)";
  if (c.command) return [c.command, ...(Array.isArray(c.args) ? c.args : [])].map(String).join(' ');
  if (c.url) return (c.type ? c.type + ' ' : '') + c.url;
  return c.type || '';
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
  return Object.keys(servers).map((name) => ({ name, source, description: mcpWhat(servers[name]), file, line: lines ? keyLine(text, name) : 0 }));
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
 * Every MCP server Claude Code or Codex would start for a folder: the folder's .mcp.json, the user's for this folder and
 * everywhere (~/.claude.json), each enabled plugin's (.mcp.json, or mcpServers in its plugin.json), then Codex's config.toml.
 */
function listMcp({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), userFile = path.join(os.homedir(), '.claude.json'), codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex') } = {}) {
  const out = [];
  if (dir) out.push(...fromMcpJson(path.join(dir, '.mcp.json'), 'this folder'));
  const user = json(userFile) || {};
  const local = (dir && user.projects && user.projects[dir] && user.projects[dir].mcpServers) || {};
  for (const name of Object.keys(local)) out.push({ name, source: 'this folder (yours)', description: mcpWhat(local[name]), file: userFile, line: 0 });
  for (const name of Object.keys(user.mcpServers || {})) out.push({ name, source: 'yours', description: mcpWhat(user.mcpServers[name]), file: userFile, line: 0 });
  for (const p of plugins(home)) {
    const own = path.join(p.root, '.mcp.json');
    if (fs.existsSync(own)) { out.push(...fromMcpJson(own, p.name, { lines: false })); continue; }
    const pj = path.join(p.root, '.claude-plugin', 'plugin.json'), conf = (json(pj) || {}).mcpServers;
    if (conf && typeof conf === 'object') for (const name of Object.keys(conf)) out.push({ name, source: p.name, description: mcpWhat(conf[name]), file: pj, line: 0 });
  }
  out.push(...codexMcp(path.join(codexHome, 'config.toml')));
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

/** Sub-agent definitions: .claude/agents/*.md of the folder, the user's, and each enabled plugin's agents/. */
function listAgents({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  const from = (root, source, prefix) => mdFiles(root, false).map((f) => { const h = firstWords(read(f.file)); return { name: prefix + (h.name || f.base), source, description: h.description, file: f.file }; });
  const out = [];
  if (dir) out.push(...from(path.join(dir, '.claude', 'agents'), 'this folder', ''));
  out.push(...from(path.join(home, 'agents'), 'yours', ''));
  for (const p of plugins(home)) out.push(...from(path.join(p.root, 'agents'), p.name, p.name + ':'));
  return out;
}

/** Slash commands of Markdown files: .claude/commands of the folder, the user's, each plugin's; a subfolder is a namespace. */
function listCommands({ dir, home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') } = {}) {
  const from = (root, source, prefix) => mdFiles(root, true)
    .map((f) => ({ name: '/' + prefix + f.under.concat(f.base).join(':'), source, description: firstWords(read(f.file)).description, file: f.file }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const out = [];
  if (dir) out.push(...from(path.join(dir, '.claude', 'commands'), 'this folder', ''));
  out.push(...from(path.join(home, 'commands'), 'yours', ''));
  for (const p of plugins(home)) out.push(...from(path.join(p.root, 'commands'), p.name, p.name + ':'));
  return out;
}

const YOUR_SETTINGS = 'your settings';   // the source of a row that says rules are switched off, and opens the setting

/**
 * The Rules tab's list: what a tab's topic is asked with (topicRules), then what Needs you's small model goes by
 * (needsYouRules, note 612). `off`: topics are switched off (Topic.SETTING false). `tldr` and `filter`: the model runs at
 * all, and its verdict moves rows (needsRule.js, its two settings).
 * @param {{ off?: boolean, tab?: { id: string, title: string }, companyFile?: string, home?: string, tldr?: boolean, filter?: boolean }} o
 */
function listRules({ off, tab, companyFile, home = os.homedir(), tldr = true, filter = true } = {}) {
  let text = ''; try { text = companyFile ? fs.readFileSync(companyFile, 'utf8') : ''; } catch (_) { /* none to read */ }
  const c = companyFile ? require('./company').readCompany(companyFile, { home }) : null;
  const company = c && c.ok ? c.company : null;
  const its = (name, key, description) => ({ name, source: company.name, description, file: companyFile, line: keyLine(text, key) });
  return [...topicRules({ off, tab, company, its, home }), ...needsYouRules({ tldr, filter, company, its, home })];
}

/**
 * The rules a tab's topic is asked with (src/topic.js), the one that wins first: the tab in front's own (the file its agent
 * writes), the company's (topic in the company file, at its entry), then Agentic Works' own, shown read-only. Each says its
 * rule and the most words it lets a topic have. With topics switched off, one row says so instead, and opens the setting:
 * no rule is used.
 */
function topicRules({ off, tab, company, its, home }) {
  const Topic = require('./topic'), name = 'topic';
  if (off) return [{ name, source: YOUR_SETTINGS, description: `Off: no tab names or shows a topic (${Topic.SETTING})`, file: Topic.SETTING_TARGET }];
  const say = (r) => (r.rule ? r.rule + (r.words ? ` · up to ${r.words} words` : '') : `Topics of up to ${r.words} words`);
  const out = [], file = tab ? Topic.ruleFile(tab.id, home) : '';
  let own = null; try { own = file ? Topic.readRule(fs.readFileSync(file, 'utf8')) : null; } catch (_) { /* it has none */ }
  if (own) out.push({ name, source: `${tab.title} (this tab)`, description: say(own), file });
  if (company && company.topic) out.push(its(name, 'topic', say(company.topic)));
  out.push({ name, source: 'Agentic Works', description: `SAME, or a new topic of 2 to ${Topic.limit()} words`, file: Topic.DEFAULT_RULE });
  return out;
}

/**
 * What Needs you's small model goes by (src/needsRule.js), the one that wins first: the user's own rule, there with none
 * too, so that it can be found (a click makes its file); the company's (needsYou in the company file, at its entry); then
 * Agentic Works' own, shown read-only. A rule not used whole, or that can't be read, says so before its text. With no
 * TL;DRs one row says so instead, as no rule is used; with Not for you alone off, a row before them says what they still do.
 */
function needsYouRules({ tldr, filter, company, its, home }) {
  const NeedsRule = require('./needsRule'), name = 'needs you';
  const off = (setting, description) => ({ name, source: YOUR_SETTINGS, description: `Off: ${description} (${setting})`, file: NeedsRule.targetOf(setting) });
  if (!tldr) return [off(NeedsRule.TLDR_SETTING, 'no TL;DRs, and nothing goes to Not for you')];
  const own = NeedsRule.ownRule(home), max = `${NeedsRule.MAX_RULE.toLocaleString('en-US')} characters`;
  const say = !own ? 'None yet. Tell any tab what matters to you, or click to write it.'
    : own.error ? `It can't be read, so it isn't used: ${own.error}`
      : !own.rule ? `Its first line has more than ${max}, so none of it is used.`
        : (own.over ? `Only what fits in ${max} is used: ` : '') + own.rule;
  const out = filter ? [] : [off(NeedsRule.FILTER_SETTING, 'nothing goes to Not for you, and the rules only shape the TL;DR')];
  out.push({ name, source: 'yours', description: say, file: NeedsRule.ruleFile(home) });
  if (company && company.needsYou) out.push(its(name, 'needsYou', company.needsYou.rule));
  out.push({ name, source: 'Agentic Works', description: 'Only a sure "nothing asked of you" goes to Not for you', file: NeedsRule.DEFAULT_RULE });
  return out;
}

module.exports = { listSkills, skillHead, listMcp, listAgents, listCommands, listRules, listCompanySkills };
