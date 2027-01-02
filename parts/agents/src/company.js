'use strict';
// The company file: ~/.config/agentic-works/company.json, written by a company's installer (AGENTIC_WORKS_COMPANY_FILE overrides the
// path). It names an LLM gateway and the MCP servers the company offers. readCompany validates it whole: any error
// makes the file invalid, and the error starts with the path of the offending value (mcpServers[1].connect.kind: ...).
// The exceptions are the optional jira, email, teams, topic, needsYou and skillPack sections, folder, keepSignIns and a
// server's connect.button, connect.screen and connect.keep: a bad value there is dropped with a note (readCompany's
// notes), and the rest of the file still loads.
// This file is copied byte for byte to parts/agents/src/company.js (a part never requires Agentic Works' src/); an Agentic Works test
// checks the copies match.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The copy Agentic Works unpacked from the company's location (agenticWorks.companySource, note 822) comes before the
// installer's company.json: ~/.config/agentic-works/company/company.json, when it is there.
function companyFile({ env = process.env, home = os.homedir() } = {}) {
  if (env.AGENTIC_WORKS_COMPANY_FILE) return env.AGENTIC_WORKS_COMPANY_FILE;
  const dir = path.join(home, '.config', 'agentic-works');
  const copy = path.join(dir, 'company', 'company.json');
  return fs.existsSync(copy) ? copy : path.join(dir, 'company.json');
}

class Invalid extends Error {
  constructor(at, message) {
    super(at ? `${at}: ${message}` : message);
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isString = (v) => typeof v === 'string';
const isHttp = (v) => {
  if (!isString(v)) return false;
  try {
    const p = new URL(v).protocol;
    return p === 'http:' || p === 'https:';
  } catch (e) {
    return false;
  }
};
const isHttps = (v) => {
  if (!isString(v)) return false;
  try {
    return new URL(v).protocol === 'https:';
  } catch (e) {
    return false;
  }
};
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const ID = /^[A-Za-z0-9_-]+$/;
const KINDS = ['tokenPage', 'command', 'mcpTool', 'none'];
const TOKEN = '${token}';

const expand = (p, home) => (p === '~' ? home : p.startsWith('~/') ? path.join(home, p.slice(2)) : p);

function stringMap(v, at) {
  if (!isObject(v)) throw new Invalid(at, 'must be an object of strings');
  for (const [k, val] of Object.entries(v)) if (!isString(val)) throw new Invalid(`${at}.${k}`, 'must be a string');
  return { ...v };
}

function stringArray(v, at) {
  if (!Array.isArray(v)) throw new Invalid(at, 'must be an array of strings');
  v.forEach((s, i) => { if (!isString(s)) throw new Invalid(`${at}[${i}]`, 'must be a string'); });
  return v.slice();
}

function gateway(g, home) {
  if (!isObject(g)) throw new Invalid('gateway', 'must be an object');
  if (!isString(g.name) || !g.name) throw new Invalid('gateway.name', 'must be a non-empty string');
  if (!Array.isArray(g.baseUrls) || g.baseUrls.length === 0) throw new Invalid('gateway.baseUrls', 'must be a non-empty array of URLs');
  g.baseUrls.forEach((u, i) => { if (!isHttp(u)) throw new Invalid(`gateway.baseUrls[${i}]`, 'must be an http or https URL'); });
  if (!isHttp(g.keyPage)) throw new Invalid('gateway.keyPage', 'must be an http or https URL');
  if (g.requiredModel !== undefined && !isString(g.requiredModel)) throw new Invalid('gateway.requiredModel', 'must be a string');
  if (g.terminal !== undefined && typeof g.terminal !== 'boolean') throw new Invalid('gateway.terminal', 'must be true or false');
  // a company installer's first run opens a Claude tab on the gateway by itself, empty, once the gateway is ready (named
  // for Get started's Talk step, gone since 2026-12-18)
  if (g.openTabOnTalk !== undefined && typeof g.openTabOnTalk !== 'boolean') throw new Invalid('gateway.openTabOnTalk', 'must be true or false');
  // the start of the names the gateway lists for its routers (models that pick a model per request): a menu group of their own
  const routerPrefixes = g.routerPrefixes === undefined ? [] : stringArray(g.routerPrefixes, 'gateway.routerPrefixes');
  routerPrefixes.forEach((s, i) => { if (!s) throw new Invalid(`gateway.routerPrefixes[${i}]`, 'must be a non-empty string'); });
  // a program that prints a fresh key on stdout (Get a key runs it, argv and no shell): its first word absolute or ~/
  const command = (v, at) => {
    if (v === undefined || v === null) return null;
    const argv = stringArray(v, at);
    if (argv.length === 0 || !argv[0]) throw new Invalid(at, 'must be a non-empty array of strings');
    argv[0] = expand(argv[0], home);
    if (!path.isAbsolute(argv[0])) throw new Invalid(`${at}[0]`, 'must be an absolute path or start with ~/');
    return argv;
  };
  const keyCommand = command(g.keyCommand, 'gateway.keyCommand');
  // a program that prints the person's budget (note 231), the same way; and the page the footer's budget reading links to
  const budgetCommand = command(g.budgetCommand, 'gateway.budgetCommand');
  if (g.usagePage !== undefined && !isHttp(g.usagePage)) throw new Invalid('gateway.usagePage', 'must be an http or https URL');
  return {
    name: g.name,
    baseUrls: g.baseUrls.slice(),
    keyPage: g.keyPage,
    requiredModel: g.requiredModel || '',
    env: g.env === undefined ? {} : stringMap(g.env, 'gateway.env'),
    keyFiles: (g.keyFiles === undefined ? [] : stringArray(g.keyFiles, 'gateway.keyFiles')).map((f) => expand(f, home)),
    terminal: g.terminal === true,
    openTabOnTalk: g.openTabOnTalk === true,
    routerPrefixes,
    keyCommand,
    budgetCommand,
    usagePage: g.usagePage || '',
  };
}

function check(c, at, home) {
  if (c === undefined || c === null) return null;
  if (!isObject(c)) throw new Invalid(at, 'must be an object');
  if (c.command !== undefined) {
    const argv = stringArray(c.command, `${at}.command`);
    if (argv.length === 0) throw new Invalid(`${at}.command`, 'must not be empty');
    argv[0] = expand(argv[0], home);
    return { kind: 'command', argv };
  }
  if (c.mcpTool !== undefined) {
    if (!isString(c.mcpTool) || !c.mcpTool) throw new Invalid(`${at}.mcpTool`, 'must be a non-empty string');
    if (c.args !== undefined && !isObject(c.args)) throw new Invalid(`${at}.args`, 'must be an object');
    return { kind: 'mcpTool', tool: c.mcpTool, args: c.args || {} };
  }
  if (c.method !== undefined || c.url !== undefined) {
    if (!isString(c.method) || !c.method) throw new Invalid(`${at}.method`, 'must be a non-empty string');
    if (!isHttp(c.url)) throw new Invalid(`${at}.url`, 'must be an http or https URL');
    if (c.body !== undefined && !isString(c.body)) throw new Invalid(`${at}.body`, 'must be a string');
    return { kind: 'request', method: c.method, url: c.url, body: c.body === undefined ? '' : c.body };
  }
  throw new Invalid(at, 'must have method and url, mcpTool, or command');
}

function register(r, at, home) {
  if (!isObject(r)) throw new Invalid(at, 'must be an object');
  if (r.type === 'http') {
    if (!isHttp(r.url)) throw new Invalid(`${at}.url`, 'must be an http or https URL');
    return { type: 'http', url: r.url, headers: r.headers === undefined ? {} : stringMap(r.headers, `${at}.headers`) };
  }
  if (r.type === 'stdio') {
    if (!isString(r.command) || !r.command) throw new Invalid(`${at}.command`, 'must be a non-empty string');
    return {
      type: 'stdio',
      command: expand(r.command, home),
      args: r.args === undefined ? [] : stringArray(r.args, `${at}.args`),
      env: r.env === undefined ? {} : stringMap(r.env, `${at}.env`),
    };
  }
  throw new Invalid(`${at}.type`, 'must be "http" or "stdio"');
}

// connect.keep: the tool's long-lived sign-in may be kept in VS Code's storage, the file that doneWhen names then
// holding only the next hour's token (note 140). renew: the company's program that gets that token; from: the tool's
// first version that lives with such a file, '' when every one does. A bad keep is dropped whole with a note, one
// with a key it doesn't know too: a mistyped from must not take over the sign-in of a tool too old for it.
const KEEP_KEYS = ['renew', 'from'];
const VERSION = /^\d/;
function keepOf(v, at, out, home, notes) {
  if (v === undefined || v === null) return null;
  const drop = (note) => { notes.push(note); return null; };
  if (!isObject(v)) return drop(`${at}: must be an object; it is ignored`);
  const other = Object.keys(v).find((k) => !KEEP_KEYS.includes(k));
  if (other !== undefined) return drop(`${at}.${other}: not one of ${KEEP_KEYS.join(', ')}; keep is ignored`);
  // the word the design gives Microsoft's sign-in, which the keeper can't renew yet
  if (v.renew === 'microsoft') return drop(`${at}.renew: this version can't renew Microsoft's sign-in yet; keep is ignored`);
  const argv = Array.isArray(v.renew) && v.renew.every(isString) ? v.renew.slice() : [];
  if (argv.length) argv[0] = expand(argv[0], home);
  if (!argv.length || !path.isAbsolute(argv[0])) return drop(`${at}.renew: must be a command whose program is an absolute path or starts with ~/; keep is ignored`);
  if (v.from !== undefined && !(isString(v.from) && VERSION.test(v.from))) return drop(`${at}.from: must be a version, such as 1.2.0; keep is ignored`);
  if (!out.doneWhen) return drop(`${at}: needs doneWhen, whose file is the one kept; it is ignored`);
  // a relative one would name a different file in every folder a program starts in
  if (!path.isAbsolute(out.doneWhen.file)) return drop(`${at}: the file of doneWhen must be an absolute path or start with ~/; it is ignored`);
  return { renew: argv, from: v.from || '' };
}

function connect(c, at, reg, home, notes) {
  if (c === undefined) c = { kind: 'none' };
  if (!isObject(c)) throw new Invalid(at, 'must be an object');
  if (!KINDS.includes(c.kind)) throw new Invalid(`${at}.kind`, `must be one of ${KINDS.join(', ')}`);
  const out = { kind: c.kind, args: {}, complete: null, doneWhen: null, check: null, button: '', screen: false, keep: null };
  if (c.kind === 'tokenPage') {
    if (!isHttp(c.page)) throw new Invalid(`${at}.page`, 'must be an http or https URL');
    out.page = c.page;
  }
  if (c.kind === 'command') {
    if (!Array.isArray(c.command) || c.command.length === 0) throw new Invalid(`${at}.command`, 'must be a non-empty array of strings');
    out.command = stringArray(c.command, `${at}.command`);
    out.command[0] = expand(out.command[0], home);
  }
  if (c.kind === 'mcpTool') {
    if (!isString(c.tool) || !c.tool) throw new Invalid(`${at}.tool`, 'must be a non-empty string');
    if (reg.type !== 'stdio') throw new Invalid(`${at.replace(/connect$/, 'register')}.type`, 'must be "stdio" for a connect kind of mcpTool');
    out.tool = c.tool;
  }
  if (c.args !== undefined) {
    if (!isObject(c.args)) throw new Invalid(`${at}.args`, 'must be an object');
    out.args = c.args;
  }
  if (c.complete !== undefined && c.complete !== null) {
    if (!isObject(c.complete)) throw new Invalid(`${at}.complete`, 'must be an object');
    out.complete = c.complete;
  }
  if (c.doneWhen !== undefined && c.doneWhen !== null) {
    if (!isObject(c.doneWhen) || !isString(c.doneWhen.file) || !c.doneWhen.file) throw new Invalid(`${at}.doneWhen`, 'must be an object with a file');
    out.doneWhen = { file: expand(c.doneWhen.file, home) };
  } else if (c.kind === 'command') {
    throw new Invalid(`${at}.doneWhen`, 'is required for a connect kind of command');
  }
  out.check = check(c.check, `${at}.check`, home);
  // button: the Connect button's label for a command or mcpTool row (e.g. "Sign in with <provider>")
  if (c.button !== undefined && c.button !== null) {
    const b = isString(c.button) ? c.button.trim() : '';
    if (c.kind !== 'command' && c.kind !== 'mcpTool') notes.push(`${at}.button: only a command or mcpTool row has a button; it is ignored`);
    else if (!b || b.length > 40 || /[\u0000-\u001f\u007f]/.test(b)) notes.push(`${at}.button: must be a string of 1 to 40 characters; it is ignored`);
    else out.button = b;
  }
  // screen: the command's sign-in shows a window on the computer Agentic Works runs on, so a window whose person is at
  // another one doesn't offer the tool before it is signed in (src/extension.js, note 314)
  if (c.screen !== undefined && c.screen !== null) {
    if (typeof c.screen !== 'boolean') notes.push(`${at}.screen: must be true or false; it is ignored`);
    else if (c.screen && c.kind !== 'command') notes.push(`${at}.screen: only a command row's sign-in shows a window; it is ignored`);
    else out.screen = c.screen;
  }
  out.keep = keepOf(c.keep, `${at}.keep`, out, home, notes);
  return out;
}

// install: where a server's program comes from when it isn't there yet: a GitHub release's asset for this platform,
// downloaded with gh (src/tools.js) and put at `to`. Everything that reaches gh's argv is checked here: no value can
// start with "-" (an option), and an asset name is a file name, not a path.
const PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64'];
const REPO = /^[\w.-]+\/[\w.-]+$/;

function install(v, at, home) {
  if (v === undefined || v === null) return null;
  if (!isObject(v)) throw new Invalid(at, 'must be an object');
  const g = v.github;
  if (!isObject(g)) throw new Invalid(`${at}.github`, 'must be an object');
  if (!isString(g.repo) || !REPO.test(g.repo)) throw new Invalid(`${at}.github.repo`, 'must be owner/name');
  const tag = g.tag === undefined ? 'latest' : g.tag;
  if (!isString(tag) || !tag || tag.startsWith('-')) throw new Invalid(`${at}.github.tag`, 'must be "latest" or a tag that does not start with -');
  if (!isObject(g.assets)) throw new Invalid(`${at}.github.assets`, 'must be an object of asset names by platform');
  const assets = {};
  for (const k of PLATFORMS) {
    const a = g.assets[k];
    if (a === undefined) continue;
    if (!isString(a) || !a || a.includes('/') || a.startsWith('-')) throw new Invalid(`${at}.github.assets.${k}`, 'must be a file name, with no / and not starting with -');
    assets[k] = a;
  }
  if (!isString(v.to) || !v.to) throw new Invalid(`${at}.to`, 'must be a non-empty string');
  const to = expand(v.to, home);
  if (!path.isAbsolute(to)) throw new Invalid(`${at}.to`, 'must be an absolute path or start with ~/');
  return { github: { repo: g.repo, tag, assets }, to };
}

const CATALOG = Symbol('skillCatalog');   // in `seen`: a server already marked skillCatalog
function server(s, i, seen, keepers, home, notes) {
  const at = `mcpServers[${i}]`;
  if (!isObject(s)) throw new Invalid(at, 'must be an object');
  if (!isString(s.id) || !ID.test(s.id)) throw new Invalid(`${at}.id`, 'must be letters, digits, _ or -');
  if (seen.has(s.id)) throw new Invalid(`${at}.id`, `"${s.id}" is used twice`);
  seen.add(s.id);
  if (!isString(s.name)) throw new Invalid(`${at}.name`, 'must be a string');
  if (!isString(s.about)) throw new Invalid(`${at}.about`, 'must be a string');
  const reg = register(s.register, `${at}.register`, home);
  const conn = connect(s.connect, `${at}.connect`, reg, home, notes);
  // one file, one keeper (note 140): of two servers that name it, the first
  if (conn.keep) {
    const file = path.resolve(conn.doneWhen.file);
    if (keepers.has(file)) {
      notes.push(`${at}.connect.keep: ${keepers.get(file)} keeps that file already; it is ignored`);
      conn.keep = null;
    } else keepers.set(file, s.id);
  }
  if (conn.kind !== 'tokenPage' && JSON.stringify(reg).includes(TOKEN)) {
    throw new Invalid(`${at}.register`, `${TOKEN} may appear only in a tokenPage server's register`);
  }
  // never on a command line (argv is visible to every process), nor in a URL: only in headers or env
  const onArgv = reg.type === 'http' ? [['url', reg.url]] : [['command', reg.command], ...reg.args.map((a, j) => [`args[${j}]`, a])];
  for (const [k, v] of onArgv) {
    if (v.includes(TOKEN)) throw new Invalid(`${at}.register.${k}`, `${TOKEN} may appear only in headers or env`);
  }
  // skillCatalog: this server is the company's skill catalog (its skills found and fetched through the server): the
  // Skills and MCP lists (parts/agents) have one switch for it, which registers it for Claude or takes it out
  // (src/skillChoices.js)
  if (s.skillCatalog !== undefined && typeof s.skillCatalog !== 'boolean') throw new Invalid(`${at}.skillCatalog`, 'must be true or false');
  if (s.skillCatalog === true) {
    if (seen.has(CATALOG)) throw new Invalid(`${at}.skillCatalog`, 'only one server may be the skill catalog');
    seen.add(CATALOG);
  }
  const list = skillList(s.skillList, `${at}.skillList`, s.skillCatalog === true, reg);
  // secretFilter: Connect your tools gives Claude Code this server with aw-mcp-filter in front of it, which hides the
  // secrets in its answers (note 722; src/tools.js). The filter starts the server's own command: a stdio server only
  if (s.secretFilter !== undefined && typeof s.secretFilter !== 'boolean') throw new Invalid(`${at}.secretFilter`, 'must be true or false');
  if (s.secretFilter === true && reg.type !== 'stdio') throw new Invalid(`${at}.secretFilter`, 'only a server started as a command (stdio) can have the filter');
  return { id: s.id, name: s.name, about: s.about, register: reg, connect: conn, install: install(s.install, `${at}.install`, home), skillCatalog: s.skillCatalog === true,
    skillList: list, secretFilter: s.secretFilter === true, codex: codexTabs(s.codex, `${at}.codex`, s.skillCatalog === true, reg, conn, notes) };
}

// codex: Codex tabs are given this server too, through Agentic Works' bridge (note 823). instructions: what Codex is told
// it is for, '' for the server's own words. skills: how a skill is got, null for no way: search, the server's tool that
// finds them, and from, the https address that answers with one's zip or its address, `${name}` standing for its name.
// The skill catalog only, reached over http with a token from a page. A codex with anything wrong in it, a key it doesn't
// know too, is dropped whole with a note, and the server stays as it was for Claude.
const NAME = '${name}';
const MAX_WORDS = 160;   // Codex shows its model 250 characters, and the last are for how to get a skill
const TOOL = /^[A-Za-z0-9_.-]{1,128}$/;
function codexTabs(v, at, isCatalog, reg, conn, notes) {
  if (v === undefined || v === null) return null;
  const drop = (note) => { notes.push(note); return null; };
  if (!isObject(v)) return drop(`${at}: must be an object; it is ignored`);
  if (!isCatalog) return drop(`${at}: only the skill catalog (skillCatalog: true) may have it; it is ignored`);
  if (reg.type !== 'http') return drop(`${at}: only an http server may have it; it is ignored`);
  if (conn.kind !== 'tokenPage') return drop(`${at}: only a server with a token from a page (connect.kind tokenPage) may have it; it is ignored`);
  const wrong = (key, why) => drop(`${at}.${key}: ${why}; codex is ignored`);
  const unknown = (o, keys) => Object.keys(o).find((k) => !keys.includes(k));
  const other = unknown(v, ['instructions', 'skills']);
  if (other !== undefined) return wrong(other, 'not one of instructions, skills');
  const out = { instructions: '', skills: null };
  if (v.instructions !== undefined) {
    out.instructions = isString(v.instructions) ? v.instructions.trim() : '';
    if (!out.instructions || out.instructions.length > MAX_WORDS || /[\u0000-\u001f\u007f]/.test(out.instructions)) return wrong('instructions', `must be 1 to ${MAX_WORDS} characters on one line`);
  }
  const s = v.skills;
  if (s === undefined || s === null) return out;
  if (!isObject(s)) return wrong('skills', 'must be an object');
  const odd = unknown(s, ['search', 'from']);
  if (odd !== undefined) return wrong(`skills.${odd}`, 'not one of search, from');
  if (!isString(s.search) || !TOOL.test(s.search)) return wrong('skills.search', "must be the name of one of the server's tools");
  if (!isHttps(s.from) || !s.from.includes(NAME)) return wrong('skills.from', `must be an https URL with ${NAME} in it`);
  if (s.from.includes(TOKEN)) return wrong('skills.from', `${TOKEN} may appear only in headers or env`);
  // in the host, a skill's name would say who gets the token
  if (new URL(s.from.split(NAME).join('x')).origin !== new URL(s.from.split(NAME).join('y')).origin) return wrong('skills.from', `${NAME} must come after the host`);
  out.skills = { search: s.search, from: s.from };
  return out;
}

// skillList: where the skill catalog's skills are listed, for the Skills tab's tree (parts/agents): an https address
// answering a GET with a JSON array, fetched with the register's headers (so only on an http catalog), and `open`, the
// groups shown first. No token in the address: it goes only in headers.
function skillList(v, at, isCatalog, reg) {
  if (v === undefined || v === null) return null;
  if (!isObject(v)) throw new Invalid(at, 'must be an object');
  if (!isCatalog) throw new Invalid(at, 'only the skill catalog (skillCatalog: true) may have one');
  if (reg.type !== 'http') throw new Invalid(at, 'only an http server may have one: it is fetched with its headers');
  if (!isHttps(v.url)) throw new Invalid(`${at}.url`, 'must be an https URL');
  if (v.url.includes(TOKEN)) throw new Invalid(`${at}.url`, `${TOKEN} may appear only in headers or env`);
  const open = v.open === undefined ? [] : v.open;
  if (!Array.isArray(open) || !open.every((g) => isString(g) && g)) throw new Invalid(`${at}.open`, 'must be an array of group names');
  return { url: v.url, open: [...open] };
}

// jira: the company's Jira site and the user's email, for the Get started page to fill in: { site, email }, both
// optional. Never a token: any other field (a token among them) is ignored. A bad value is dropped with a note.
function jira(j, notes) {
  const out = { site: '', email: '' };
  if (j === undefined || j === null) return out;
  if (!isObject(j)) { notes.push('jira: must be an object; it is ignored'); return out; }
  if (j.site !== undefined) {
    if (isHttps(j.site)) out.site = j.site;
    else notes.push('jira.site: must be an https URL; it is ignored');
  }
  if (j.email !== undefined) {
    if (isString(j.email) && EMAIL.test(j.email)) out.email = j.email;
    else notes.push('jira.email: must be an email address; it is ignored');
  }
  return out;
}

// email: the Get started page asks for the user's address on the company's domain, and the company's tools get it in
// the environment variable named here (never on a command line): { domain, env, example, gitOrgs }, all but domain
// optional. example is the name part the box shows in grey before @<domain> (the company's own format, such as
// first.last; Agentic Works' page shows your.name without one): a bad one is ignored with a note. gitOrgs: the
// company's GitHub organizations, whose repos commit as the saved address (src/gitIdentity.js writes the git rule when
// the step saves it); each is kept as written, once in any case (as GitHub's names are), a name GitHub would not take
// (letters and digits, single hyphens inside, up to 39 characters) is left out with a note, and anything but a list
// is ignored with one. A bad domain or env drops the section with a note: no email step then.
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;
const EXAMPLE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;
const GITHUB_ORG = /^[A-Za-z0-9](-?[A-Za-z0-9])*$/;
const RESERVED_ENV = /^(PATH|HOME|SHELL|USER|LOGNAME|TMPDIR|NODE_OPTIONS|NODE_PATH|PYTHONPATH|LD_.*|DYLD_.*)$/;
function email(e, notes) {
  if (e === undefined || e === null) return null;
  if (!isObject(e)) { notes.push('email: must be an object; it is ignored'); return null; }
  const domain = isString(e.domain) ? e.domain.trim().toLowerCase() : '';
  if (!DOMAIN.test(domain) || domain.length > 253) { notes.push('email.domain: must be a domain name, such as example.com; the email section is ignored'); return null; }
  let env = '';
  if (e.env !== undefined) {
    if (!isString(e.env) || !ENV_NAME.test(e.env) || RESERVED_ENV.test(e.env)) {
      notes.push('email.env: must be an upper-case environment variable name, not one the system uses; the email section is ignored');
      return null;
    }
    env = e.env;
  }
  let example = '';
  if (e.example !== undefined) {
    if (isString(e.example) && EXAMPLE_NAME.test(e.example)) example = e.example;
    else notes.push('email.example: must be the part of an address before the @, such as first.last; it is ignored');
  }
  const gitOrgs = [];
  if (e.gitOrgs !== undefined) {
    if (!Array.isArray(e.gitOrgs)) notes.push('email.gitOrgs: must be a list of GitHub organization names; it is ignored');
    else {
      for (const o of e.gitOrgs) {
        if (!isString(o) || o.length > 39 || !GITHUB_ORG.test(o)) notes.push(`email.gitOrgs: ${JSON.stringify(o)} is not a GitHub organization name; it is left out`);
        else if (!gitOrgs.some((g) => g.toLowerCase() === o.toLowerCase())) gitOrgs.push(o);
      }
    }
  }
  return { domain, env, example, gitOrgs };
}

// teams: codeCommand, the company's program that opens Microsoft's page for Teams' sign-in code, in a browser its other
// sign-ins share (so Microsoft knows the person already). The Get started page's Copy code & open runs it with the page's
// URL as its last argument and the code in AGENTIC_WORKS_DEVICE_CODE (src/codeCommand.js). rooms: how the names of its
// meeting rooms start, which goes to the setting teams.calendar.rooms (note 313). timeOff: what the company files days off
// in, { name, command, page }: the program that answers for it, checked as codeCommand is, which the Calendar tab's Time off
// asks (src/timeOff.js, note 314); page, optional: its https page for asking, which a window whose person is at another
// computer opens instead. A bad value is dropped with a note.
function teams(t, home, notes) {
  if (t === undefined || t === null) return null;
  if (!isObject(t)) { notes.push('teams: must be an object; it is ignored'); return null; }
  const out = {};
  const program = (c, at) => {
    if (!Array.isArray(c) || c.length === 0 || !c.every((s) => isString(s) && s)) { notes.push(`${at}: must be a non-empty array of non-empty strings; it is ignored`); return null; }
    const argv = [expand(c[0], home), ...c.slice(1)];
    if (path.isAbsolute(argv[0])) return argv;
    notes.push(`${at}[0]: must be an absolute path or start with ~/; it is ignored`);
    return null;
  };
  if (t.codeCommand !== undefined && t.codeCommand !== null) {
    const argv = program(t.codeCommand, 'teams.codeCommand');
    if (argv) out.codeCommand = argv;
  }
  if (t.timeOff !== undefined && t.timeOff !== null) {
    const name = isObject(t.timeOff) && isString(t.timeOff.name) ? t.timeOff.name.trim() : '';
    if (!name || name.length > 40) notes.push('teams.timeOff: must be an object with a name of 1 to 40 characters and a command; it is ignored');
    else {
      const command = program(t.timeOff.command, 'teams.timeOff.command'), { page } = t.timeOff;
      if (command) {
        out.timeOff = { name, command };
        if (isHttps(page)) out.timeOff.page = page;
        else if (page !== undefined && page !== null) notes.push('teams.timeOff.page: must be an https URL; it is ignored');
      }
    }
  }
  if (t.rooms !== undefined && t.rooms !== null) {
    if (isString(t.rooms) && t.rooms.trim() && t.rooms.length <= 100) out.rooms = t.rooms.trim();
    else notes.push('teams.rooms: must be text of 1 to 100 characters; it is ignored');
  }
  return Object.keys(out).length ? out : null;
}

// signIn: the company's second Claude profile, a sign-in on the company email (note 821). name: the profile's name,
// which must differ from the gateway profile's (the company's name); browserCommand: the program its sign-in page opens
// in, checked as teams.codeCommand is. It needs the email section, whose address it signs in as. A bad value is
// dropped with a note: a bad name drops the profile, a bad program leaves it, its page opening as note 230 steers it.
const SIGN_IN_NAME_MAX = 200;
function signIn(s, home, notes, company) {
  if (s === undefined || s === null) return null;
  if (!isObject(s)) { notes.push('signIn: must be an object; it is ignored'); return null; }
  if (!company.email) { notes.push('signIn: needs the email section, whose address it signs in as; it is ignored'); return null; }
  const name = isString(s.name) ? s.name.trim() : '';
  if (!name || name.length > SIGN_IN_NAME_MAX) { notes.push(`signIn.name: must be text of 1 to ${SIGN_IN_NAME_MAX} characters; it is ignored`); return null; }
  if (name.toLowerCase() === company.name.trim().toLowerCase()) {
    notes.push("signIn.name: must differ from the company's name, which its gateway's profile has; it is ignored");
    return null;
  }
  let browserCommand = null;
  if (s.browserCommand !== undefined && s.browserCommand !== null) {
    const c = s.browserCommand;
    if (!Array.isArray(c) || c.length === 0 || !c.every((w) => isString(w) && w)) {
      notes.push('signIn.browserCommand: must be a non-empty array of non-empty strings; it is ignored');
    } else {
      const argv = [expand(c[0], home), ...c.slice(1)];
      if (path.isAbsolute(argv[0])) browserCommand = argv;
      else notes.push('signIn.browserCommand[0]: must be an absolute path or start with ~/; it is ignored');
    }
  }
  return { name, browserCommand };
}

// topic: the company's rule for a tab's topic, the few words its working line shows while it works (parts/agents/src/topic.js):
// rule, text the topic question carries; words, the most words a topic may have, 2 to 12 (4 without). Either alone. A bad
// part is dropped with a note; a tab's own rule wins over it.
const TOPIC_RULE_MAX = 500;
function topic(t, notes) {
  if (t === undefined || t === null) return null;
  if (!isObject(t)) { notes.push('topic: must be an object; it is ignored'); return null; }
  const out = { rule: '', words: 0 };
  if (t.rule !== undefined) {
    const r = isString(t.rule) ? t.rule.trim() : '';
    if (!r || r.length > TOPIC_RULE_MAX || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(r)) notes.push(`topic.rule: must be text of 1 to ${TOPIC_RULE_MAX} characters; it is ignored`);
    else out.rule = r;
  }
  if (t.words !== undefined) {
    if (!Number.isInteger(t.words) || t.words < 2 || t.words > 12) notes.push('topic.words: must be a whole number from 2 to 12; it is ignored');
    else out.words = t.words;
  }
  return out.rule || out.words ? out : null;
}

// needsYou: the company's rule for Needs you (note 612), words that the model sorting Teams and Email goes by, for
// everyone the file is for: { rule }. A person's own rule wins where the two disagree. A bad one is dropped with a note.
const NEEDS_YOU_RULE_MAX = 1000;
function needsYou(n, notes) {
  if (n === undefined || n === null) return null;
  if (!isObject(n)) { notes.push('needsYou: must be an object; it is ignored'); return null; }
  if (n.rule === undefined) return null;
  const r = isString(n.rule) ? n.rule.trim() : '';
  if (!r || r.length > NEEDS_YOU_RULE_MAX || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(r)) {
    notes.push(`needsYou.rule: must be text of 1 to ${NEEDS_YOU_RULE_MAX} characters; it is ignored`);
    return null;
  }
  return { rule: r };
}

// skillPack: the skill pack new chats start with until the user picks one (note 251), { default: <id> }. The ids are those of
// PACKS in parts/agents/src/skillPacks.js, then 'none' (a test keeps the two lists equal). A bad value is dropped with a note.
const SKILL_PACK_IDS = ['tstack', 'pstack', 'superpowers', 'trivialpowers', 'none'];
function skillPack(s, notes) {
  if (s === undefined || s === null) return null;
  if (!isObject(s)) { notes.push('skillPack: must be an object; it is ignored'); return null; }
  if (s.default === undefined) return null;
  if (!SKILL_PACK_IDS.includes(s.default)) { notes.push(`skillPack.default: must be one of ${SKILL_PACK_IDS.join(', ')}; it is ignored`); return null; }
  return { default: s.default };
}

// notes: the company's own text at the top of a step's details (the GitHub step's, say: how its people get access),
// keyed as steps is (gateway, talk, signIn) or by step id; markdown, rendered by the page's details renderer (escaped,
// https links only). A bad one is dropped with a note; the rest stay. talk's is still read, and shown nowhere: the
// talk step is gone (2026-12-18), and a company's file that has one still loads. secrets' too: that step went on 2026-12-21.
const NOTE_KEYS = { github: 'github', email: 'email', gateway: 'claude', talk: 'agents', tools: 'tools', teams: 'teams',
  jira: 'jira', secrets: 'secrets', codebase: 'codebase', parts: 'parts', signIn: 'companySignIn' };
const NOTE_MAX = 2000;
function stepNotes(n, notes) {
  const out = {};
  if (n === undefined || n === null) return out;
  if (!isObject(n)) { notes.push('notes: must be an object; it is ignored'); return out; }
  for (const [k, v] of Object.entries(n)) {
    if (!Object.prototype.hasOwnProperty.call(NOTE_KEYS, k)) { notes.push(`notes.${k}: not a step (${Object.keys(NOTE_KEYS).join(', ')}); it is ignored`); continue; }
    if (!isString(v) || !v.trim() || v.length > NOTE_MAX || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)) {
      notes.push(`notes.${k}: must be text of 1 to ${NOTE_MAX} characters; it is ignored`);
      continue;
    }
    out[NOTE_KEYS[k]] = v;
  }
  return out;
}

// icons: the company's own mark shown in place of a vendor's (claude, codex) on the Agents pages and their editor tabs,
// on the AI activity bar (ai), and, being drawn, on an editor tab showing that mark while its agent works (working).
// Each is a file name (or ~ path), relative to the company file's folder, of an existing .svg or .png: one file, or
// { light, dark } for light and dark themes (the pages tint the light one's shape in the theme's text colour). ai's is an
// .svg only: VS Code takes that icon from the manifest, as an .svg file in Agentic Works' folder, which the light file is
// copied over (parts/agents/src/barIcon.js); it draws the shape in the bar's colour. working's is an .svg only too, since
// it moves: the tabs drawing it in a window show one copy of it, a new one each time a tab starts drawing, so that they
// draw in step (parts/agents/src/workingIcon.js). A bad entry is dropped with a note; the rest stay.
const ICON_KINDS = ['claude', 'codex', 'ai', 'working'];
const SVG = /\.svg$/i, SVG_OR_PNG = /\.(svg|png)$/i;
const ICON_FILES = { claude: SVG_OR_PNG, codex: SVG_OR_PNG, ai: SVG, working: SVG };
function icons(v, home, dir, notes) {
  const out = {};
  if (v === undefined || v === null) return out;
  if (!isObject(v)) { notes.push('icons: must be an object; it is ignored'); return out; }
  const file = (f, type) => {
    if (!isString(f) || !f || !type.test(f)) return null;
    const p = path.resolve(dir, expand(f, home));
    try { return fs.statSync(p).isFile() ? p : null; } catch (_) { return null; }
  };
  for (const [k, e] of Object.entries(v)) {
    if (!ICON_KINDS.includes(k)) { notes.push(`icons.${k}: not one of ${ICON_KINDS.join(', ')}; it is ignored`); continue; }
    const light = file(isObject(e) ? e.light : e, ICON_FILES[k]), dark = file(isObject(e) ? e.dark : e, ICON_FILES[k]);
    if (!light || !dark) {
      notes.push(`icons.${k}: must name ${ICON_FILES[k] === SVG ? 'an .svg' : 'an .svg or .png'} file beside the company file, or { light, dark } of them; it is ignored`);
      continue;
    }
    out[k] = { light, dark };
  }
  return out;
}

// The fields a published company file carries (note 822). A bad value is dropped with a note, as jira's is.
// version: a whole number, 0 or more; published: { at, by } (informational); parts: which parts are on (booleans);
// statusBar: whether the status bar item shows; newTabs: whether a new-tab button shows, per agent; stepsOff: the steps
// with Not Now that are left out (null: the file says nothing; []: every step shows);
// activityBar: the activity bar's items, by the installer's names; trimTranscripts: whether a Claude tab trims a big old
// transcript, to how many days and when over how many MB (note 280), each alone; keepSignIns: whether the long-lived
// part of the tools' sign-ins is kept in VS Code's storage (note 140).
const TRIM_LEAST = { days: 7, megabytes: 5 };   // the least of each, as the settings have it
const STEPS_OFF_ALLOWED = ['email', 'secrets', 'skillPack', 'claude', 'tools', 'codebase'];
const PART_KEYS = ['agents', 'email', 'jira', 'pullRequests', 'repos', 'teams'];
const NEW_TAB_KEYS = ['claude', 'codex'];
const ACTIVITY_BAR_ITEMS = ['explorer', 'search', 'scm', 'debug', 'testing', 'extensions', 'ai', 'teams', 'email', 'jira',
  'repos'];

function booleanMap(v, keys, at, notes) {
  const out = {};
  if (v === undefined || v === null) return out;
  if (!isObject(v)) { notes.push(`${at}: must be an object; it is ignored`); return out; }
  for (const k of Object.keys(v)) {
    if (!keys.includes(k)) notes.push(`${at}.${k}: not one of ${keys.join(', ')}; it is ignored`);
    else if (typeof v[k] !== 'boolean') notes.push(`${at}.${k}: must be true or false; it is ignored`);
    else out[k] = v[k];
  }
  return out;
}

function nameList(v, allowed, at, notes) {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && allowed.includes(x))) {
    notes.push(`${at}: must be a list of names from ${allowed.join(', ')}; it is ignored`);
    return null;
  }
  return [...new Set(v)];
}

function trimTranscripts(v, notes) {
  const out = {}, at = 'trimTranscripts';
  if (v === undefined || v === null) return out;
  if (!isObject(v)) { notes.push(`${at}: must be an object; it is ignored`); return out; }
  for (const k of Object.keys(v)) {
    const limit = Object.prototype.hasOwnProperty.call(TRIM_LEAST, k);
    if (k !== 'enabled' && !limit) notes.push(`${at}.${k}: not one of enabled, ${Object.keys(TRIM_LEAST).join(', ')}; it is ignored`);
    else if (!limit && typeof v[k] !== 'boolean') notes.push(`${at}.${k}: must be true or false; it is ignored`);
    else if (limit && !(typeof v[k] === 'number' && v[k] >= TRIM_LEAST[k])) notes.push(`${at}.${k}: must be a number, ${TRIM_LEAST[k]} or more; it is ignored`);
    else out[k] = v[k];
  }
  return out;
}

function publishing(data, notes) {
  const out = { version: 0, published: null, parts: {}, statusBar: null, newTabs: {}, stepsOff: null, activityBar: null, trimTranscripts: trimTranscripts(data.trimTranscripts, notes), keepSignIns: null };
  if (data.version !== undefined) {
    if (Number.isInteger(data.version) && data.version >= 0) out.version = data.version;
    else notes.push('version: must be a whole number, 0 or more; it is ignored');
  }
  if (data.published !== undefined && data.published !== null) {
    const p = data.published;
    if (isObject(p) && isString(p.at) && p.at && isString(p.by) && p.by) out.published = { at: p.at, by: p.by };
    else notes.push('published: must be { at, by }, both text; it is ignored');
  }
  out.parts = booleanMap(data.parts, PART_KEYS, 'parts', notes);
  if (data.statusBar !== undefined && data.statusBar !== null) {
    if (typeof data.statusBar === 'boolean') out.statusBar = data.statusBar;
    else notes.push('statusBar: must be true or false; it is ignored');
  }
  out.newTabs = booleanMap(data.newTabs, NEW_TAB_KEYS, 'newTabs', notes);
  if (data.keepSignIns !== undefined && data.keepSignIns !== null) {
    if (typeof data.keepSignIns === 'boolean') out.keepSignIns = data.keepSignIns;
    else notes.push('keepSignIns: must be true or false; it is ignored');
  }
  if (data.stepsOff !== undefined) out.stepsOff = nameList(data.stepsOff, STEPS_OFF_ALLOWED, 'stepsOff', notes);
  if (data.activityBar !== undefined && data.activityBar !== null) {
    out.activityBar = nameList(data.activityBar, ACTIVITY_BAR_ITEMS, 'activityBar', notes);
  }
  return out;
}

// folder: the folder the company's people open VS Code on, whose window Agentic Works keeps on a workspace file in it
// (note 151). As VS Code writes a folder: absolute, no slash at its end. A bad one is dropped with a note.
function folderPath(v, home, notes) {
  if (v === undefined || v === null) return '';
  const p = isString(v) ? expand(v, home) : '';
  const abs = path.isAbsolute(p) ? path.resolve(p) : '';
  if (abs && abs !== path.parse(abs).root) return abs;
  notes.push('folder: must be an absolute path, or one from ~/, and not the whole disk; it is ignored');
  return '';
}

function validate(data, home, notes = [], dir = home) {
  if (!isObject(data)) throw new Invalid('', 'the file must hold a JSON object');
  if (!isString(data.name) || !data.name) throw new Invalid('name', 'must be a non-empty string');
  const company = { name: data.name, title: '', folder: folderPath(data.folder, home, notes), steps: { email: '', gateway: '', tools: '', talk: '', signIn: '' }, email: null, gateway: null, mcpServers: [], jira: { site: '', email: '' }, skills: [], hooks: [], notes: {}, icons: {}, teams: null, topic: null, needsYou: null, skillPack: null, signIn: null,
    ...publishing(data, notes) };
  // optional wording for the Get started page: its title, and the names of its email, gateway, tools and signIn steps
  // (talk, the talk step's, is still checked and kept, and unused: the step is gone since 2026-12-18)
  if (data.title !== undefined) {
    if (!isString(data.title) || !data.title) throw new Invalid('title', 'must be a non-empty string');
    company.title = data.title;
  }
  if (data.steps !== undefined) {
    if (!isObject(data.steps)) throw new Invalid('steps', 'must be an object');
    for (const k of ['email', 'gateway', 'tools', 'talk', 'signIn']) {
      const v = data.steps[k];
      if (v === undefined) continue;
      if (!isString(v) || !v) throw new Invalid(`steps.${k}`, 'must be a non-empty string');
      company.steps[k] = v;
    }
  }
  company.jira = jira(data.jira, notes);
  company.email = email(data.email, notes);
  company.notes = stepNotes(data.notes, notes);
  company.icons = icons(data.icons, home, dir, notes);
  company.teams = teams(data.teams, home, notes);
  company.signIn = signIn(data.signIn, home, notes, company);
  company.topic = topic(data.topic, notes);
  company.needsYou = needsYou(data.needsYou, notes);
  company.skillPack = skillPack(data.skillPack, notes);
  if (data.gateway !== undefined && data.gateway !== null) company.gateway = gateway(data.gateway, home);
  if (data.mcpServers !== undefined) {
    if (!Array.isArray(data.mcpServers)) throw new Invalid('mcpServers', 'must be an array');
    const seen = new Set(), keepers = new Map();   // keepers: a kept sign-in's file, and the server that keeps it
    company.mcpServers = data.mcpServers.map((s, i) => server(s, i, seen, keepers, home, notes));
  }
  if (data.skills !== undefined) company.skills = skills(data.skills, home, dir, notes);
  if (data.hooks !== undefined) company.hooks = hooks(data.hooks, home, dir);
  return company;
}

// hooks: the company's own Claude Code hooks (note 820), each a Node program that every Claude tab runs as a command hook
// in its launch settings (parts/agents/src/companyHooks.js), whose output goes back to Claude Code as it is: an input
// rewritten, a call denied, a note. id: lowercase letters, digits and single hyphens; event: one of Claude Code's
// (HOOK_EVENTS, as the Agent SDK has them); matcher: the tools it is for (Claude Code's matcher), all when absent; source:
// a .js file, ~ expanded, a relative one from the company file's folder; timeout: seconds, 1 to 600, 10 when absent.
const HOOK_EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PostToolBatch', 'Notification', 'UserPromptSubmit',
  'UserPromptExpansion', 'SessionStart', 'SessionEnd', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'PreCompact',
  'PostCompact', 'PreModelSwitch', 'PostModelSwitch', 'PermissionRequest', 'PermissionDenied', 'Setup', 'TeammateIdle',
  'TaskCreated', 'TaskCompleted', 'Elicitation', 'ElicitationResult', 'ConfigChange', 'WorktreeCreate', 'WorktreeRemove',
  'InstructionsLoaded', 'CwdChanged', 'FileChanged', 'DirectoryAdded', 'MessageDisplay'];
function hooks(v, home, dir) {
  if (!Array.isArray(v)) throw new Invalid('hooks', 'must be an array');
  const seen = new Set();
  return v.map((h, i) => {
    const at = `hooks[${i}]`;
    if (!isObject(h)) throw new Invalid(at, 'must be an object');
    if (!isString(h.id) || !SKILL_ID.test(h.id) || h.id.length > 64) throw new Invalid(`${at}.id`, 'must be lowercase letters, digits and single hyphens, at most 64');
    if (seen.has(h.id)) throw new Invalid(`${at}.id`, `${h.id} appears twice`);
    seen.add(h.id);
    if (!HOOK_EVENTS.includes(h.event)) throw new Invalid(`${at}.event`, `must be one of Claude Code's hook events, such as PreToolUse`);
    if (h.matcher !== undefined && !isString(h.matcher)) throw new Invalid(`${at}.matcher`, 'must be a string');
    if (!isString(h.source) || !/\.js$/.test(h.source)) throw new Invalid(`${at}.source`, 'must be the path of a .js file');
    if (h.timeout !== undefined && !(Number.isInteger(h.timeout) && h.timeout >= 1 && h.timeout <= 600)) throw new Invalid(`${at}.timeout`, 'must be a whole number of seconds, 1 to 600');
    return { id: h.id, event: h.event, matcher: h.matcher || '', source: path.resolve(dir, expand(h.source, home)), timeout: h.timeout || 10 };
  });
}

// skills: the agent skills that come with the company's tools, each a folder holding SKILL.md, copied by src/skills.js
// to ~/.claude/skills/<id>/ and ~/.agents/skills/<id>/. The id is the skill's name (Agent Skills: lowercase letters,
// digits and single hyphens, at most 64); source is a folder, ~ expanded, a relative one from the company file's folder.
// default: false makes a skill one the user turns on in the Skills list (src/skillChoices.js); true or absent, on until
// the user turns it off.
const SKILL_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// The ids of Agentic Works' own skills (its skills/ folder, copied by src/skills.js): a company entry with one is dropped, with a note.
const OWN_SKILL_IDS = ['agentic-works-items', 'agentic-works-needs-you', 'agentic-works-search', 'agentic-works-todo', 'agentic-works-topic'];
function skills(v, home, dir, notes) {
  if (!Array.isArray(v)) throw new Invalid('skills', 'must be an array');
  const seen = new Set();
  const out = [];
  v.forEach((k, i) => {
    const at = `skills[${i}]`;
    if (!isObject(k)) throw new Invalid(at, 'must be an object');
    if (!isString(k.id) || !SKILL_ID.test(k.id) || k.id.length > 64) throw new Invalid(`${at}.id`, 'must be lowercase letters, digits and single hyphens, at most 64');
    if (OWN_SKILL_IDS.includes(k.id)) { notes.push(`${at}.id: ${k.id} is one of Agentic Works' own skills; it is ignored`); return; }
    if (seen.has(k.id)) throw new Invalid(`${at}.id`, `${k.id} appears twice`);
    seen.add(k.id);
    if (!isString(k.source) || !k.source) throw new Invalid(`${at}.source`, 'must be a non-empty string');
    if (k.default !== undefined && typeof k.default !== 'boolean') throw new Invalid(`${at}.default`, 'must be true or false');
    out.push({ id: k.id, source: path.resolve(dir, expand(k.source, home)), default: k.default !== false });
  });
  return out;
}

function readCompany(file, { home = os.homedir() } = {}) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return { ok: false, missing: true, error: `${file} does not exist` };
    return { ok: false, missing: false, error: `${file} cannot be read: ${e.message}` };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, missing: false, error: `invalid JSON: ${e.message}` };
  }
  // notes: the values dropped from the optional sections, each starting with its path (jira.site: ...)
  const notes = [];
  try {
    return { ok: true, company: validate(data, home, notes, path.dirname(path.resolve(file))), notes };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, missing: false, error: e.message };
    throw e;
  }
}

// The user's address saved by the Get started page's email step (globalState EMAIL_KEY, which Agentic Works and its parts
// share): normalized, or '' when the company asks for none or it isn't an address on the company's domain.
const EMAIL_KEY = 'agenticWorks.email';
function companyEmail(company, value) {
  if (!company || !company.email || !isString(value)) return '';
  const v = value.trim().toLowerCase();
  if (v.length > 254 || !EMAIL.test(v) || !v.endsWith(`@${company.email.domain}`)) return '';
  return v;
}
// The environment the company's tools get it in: { [email.env]: address }, or {} with no env or no address.
function companyEmailEnv(company, value) {
  const v = companyEmail(company, value);
  return v && company.email.env ? { [company.email.env]: v } : {};
}

module.exports = { SKILL_PACK_IDS, STEPS_OFF_ALLOWED, TRIM_LEAST, companyFile, readCompany, companyEmail, companyEmailEnv, EMAIL_KEY, OWN_SKILL_IDS, HOOK_EVENTS };
