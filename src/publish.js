'use strict';
// Publish (note 822): the company file in use, the files it names beside it, and the person's recorded changes, as
// one file for everyone (src/companyArchive.js). gather reads what would go in; build makes the file from what the
// person keeps, stopping on a key or token in any text it carries; writeOut puts it in place. The command around them
// is src/publishCommand.js.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { execFile } = require('node:child_process');
const { isDeepStrictEqual, promisify } = require('node:util');
const { pack } = require('./companyArchive');
const { companyValue, companyField } = require('./companyChoices');

const execFileAsync = promisify(execFile);

const COMPANY_JSON = 'company.json';
// the activity bar's change: no setting holds it (VS Code's own state does), so it has this key of its own
const ACTIVITY_BAR_KEY = 'activityBar';
const TEXT_PROBE = 8192;   // a file with no NUL byte in its first 8 KB is text, and goes through the secret check

// The company file's paths, as src/company.js's validate() reads them. `beside`: resolved against the company file's
// folder, so a relative one is carried (a folder whole, as a skill is) and a ~ or absolute one must be on each laptop
// already. The others validate() only expands (~), and needs absolute or takes a program's name: each laptop's own
// files and programs, never carried; one written as a ~ or absolute path is listed as one that must be there.
// (mcpServers[].install.to is where a program is put, not a file that must be there: not listed.)
const each = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});
const PATH_FIELDS = [
  { at: 'icons', beside: true, paths: (d) => Object.values(obj(d.icons)).flatMap((e) => (typeof e === 'string' ? [e] : [obj(e).light, obj(e).dark])) },
  { at: 'skills[].source', beside: true, paths: (d) => each(d.skills).map((s) => obj(s).source) },
  { at: 'hooks[].source', beside: true, paths: (d) => each(d.hooks).map((h) => obj(h).source) },
  { at: 'gateway.keyFiles', paths: (d) => each(obj(d.gateway).keyFiles) },
  { at: 'gateway.keyCommand[0]', paths: (d) => [each(obj(d.gateway).keyCommand)[0]] },
  { at: 'gateway.budgetCommand[0]', paths: (d) => [each(obj(d.gateway).budgetCommand)[0]] },
  { at: 'mcpServers[].register.command', paths: (d) => each(d.mcpServers).map((s) => obj(obj(s).register).command) },
  { at: 'mcpServers[].connect.command[0]', paths: (d) => each(d.mcpServers).map((s) => each(obj(obj(s).connect).command)[0]) },
  { at: 'mcpServers[].connect.doneWhen.file', paths: (d) => each(d.mcpServers).map((s) => obj(obj(obj(s).connect).doneWhen).file) },
  { at: 'mcpServers[].connect.keep.renew[0]', paths: (d) => each(d.mcpServers).map((s) => each(obj(obj(obj(s).connect).keep).renew)[0]) },
  { at: 'mcpServers[].connect.check.command[0]', paths: (d) => each(d.mcpServers).map((s) => each(obj(obj(obj(s).connect).check).command)[0]) },
  { at: 'teams.codeCommand[0]', paths: (d) => [each(obj(d.teams).codeCommand)[0]] },
  { at: 'teams.timeOff.command[0]', paths: (d) => [each(obj(obj(d.teams).timeOff).command)[0]] },
];

const isHomeOrAbsolute = (p) => p === '~' || p.startsWith('~/') || path.isAbsolute(p);
const toName = (rel) => rel.split(path.sep).join('/');

const within = (real, dir) => real === dir || real.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);

// every file under `p` (p itself when a file), followed through links, each folder once; [] when there is nothing.
// A file or folder whose real path is outside `realDir` (a link out of the company's folder) is not followed: it goes
// in `outside` instead.
function filesUnder(p, realDir, outside, seen = new Set()) {
  let st, real;
  try { st = fs.statSync(p); real = fs.realpathSync(p); } catch { return []; }
  if (!within(real, realDir)) { outside.push(p); return []; }
  if (st.isFile()) return [p];
  if (!st.isDirectory() || seen.has(real)) return [];
  seen.add(real);
  return fs.readdirSync(p).sort().flatMap((n) => filesUnder(path.join(p, n), realDir, outside, seen));
}

// The company file's values that are each person's own (README: jira.email is "the person's email"): never published,
// whatever the file in use holds, and listed in the preview as left out.
const PERSONAL = [['jira', 'email']];
const valueAt = (o, at) => at.reduce((v, k) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v[k] : undefined), o);

// What a Publish would hold: `json`, the company file as written (null without one); `files`, those it names beside
// it ({ name: relative to its folder, with /; path; mode }); `mustBeThere`, the paths left as written; `missing`, those
// named beside it that aren't there; `leftOut`, its values that are each person's own ('jira.email'), not carried;
// `changes`, the person's ({ key, value }); `activityBarRead`, false when VS Code's activity bar was needed (no company
// file) and could not be read (so it isn't carried).
function gather({ company, companyPath, choices, readActivityBar }) {
  let json = null;
  const files = [], mustBeThere = [], missing = [], leftOut = [];
  if (company && companyPath) {
    json = JSON.parse(fs.readFileSync(companyPath, 'utf8'));
    for (const at of PERSONAL) if (valueAt(json, at) !== undefined) leftOut.push(at.join('.'));
    const dir = path.dirname(path.resolve(companyPath));
    const realDir = fs.realpathSync(dir);
    const names = new Set([COMPANY_JSON]);
    const listOutside = (p) => { if (!mustBeThere.includes(p)) mustBeThere.push(p); };
    for (const field of PATH_FIELDS) {
      for (const p of field.paths(json)) {
        if (typeof p !== 'string' || !p) continue;
        if (!field.beside) {
          if (isHomeOrAbsolute(p) && !mustBeThere.includes(p)) mustBeThere.push(p);
          continue;
        }
        const rel = isHomeOrAbsolute(p) ? null : path.relative(dir, path.resolve(dir, p));
        if (rel === null || rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
          if (!mustBeThere.includes(p)) mustBeThere.push(p);
          continue;
        }
        const outside = [];
        const found = filesUnder(path.join(dir, rel), realDir, outside);
        // a link out of the folder is as a ../ path: listed by its name in the folder, not carried
        for (const o of outside) listOutside(toName(path.relative(dir, o)));
        if (!found.length && !outside.length && !missing.includes(toName(rel))) missing.push(toName(rel));
        for (const f of found) {
          const name = toName(path.relative(dir, f));
          if (names.has(name) || name.startsWith('../')) continue;
          names.add(name);
          let mode;
          try { mode = fs.statSync(f).mode; } catch { mode = undefined; }   // gone since: build says it can't be read
          files.push({ name, path: f, mode });
        }
      }
    }
  }
  const changes = [];
  const chosen = (choices && choices.chosen) || {};
  for (const [key, value] of Object.entries(chosen)) {
    // with no company file, the bar as read now, below: nothing recorded it against a company's
    if (key === ACTIVITY_BAR_KEY && !company) continue;
    const at = companyField(key);
    if (!at) continue;   // not a setting a company file holds: the person's own (an address, a token) stays theirs
    if (companyValue(setAt({}, at, value), key) === undefined) continue;   // not a value the company file takes
    if (company && isDeepStrictEqual(companyValue(company, key), value)) continue;
    changes.push({ key, value });
  }
  // With a company file, its bar stands unless the person's change is recorded (above): the bar as it shows may not
  // have taken a newer company bar yet (that comes from VS Code's next start).
  if (company) return { json, files, mustBeThere, missing, leftOut, changes, activityBarRead: true };
  const bar = readActivityBar ? readActivityBar() : null;
  if (Array.isArray(bar)) changes.push({ key: ACTIVITY_BAR_KEY, value: bar });
  return { json, files, mustBeThere, missing, leftOut, changes, activityBarRead: Array.isArray(bar) };
}

function setAt(o, at, value) {
  let x = o;
  for (const k of at.slice(0, -1)) {
    if (x[k] === null || typeof x[k] !== 'object' || Array.isArray(x[k])) x[k] = {};
    x = x[k];
  }
  x[at[at.length - 1]] = value;
  return o;
}

// Whether Publish asks for the company's icon: no company file, or one that names no mark for Claude's tabs or the
// activity bar. One that names either is left as its company made it.
const needsIcon = (json) => { const i = obj(obj(json).icons); return !i.claude && !i.ai; };

// `icon` ({ light, dark? }: paths of .svg files) put into the company file `out` as the mark of Claude's tabs and the
// activity bar, under names no entry has. Returns what is wrong, or null with its files added to `entries`.
function addIcon(out, entries, icon) {
  const mark = {};
  for (const [theme, base] of [['light', 'company-icon'], ['dark', 'company-icon-dark']]) {
    if (!icon[theme]) continue;
    const label = path.basename(icon[theme]);
    let data;
    try { data = fs.readFileSync(icon[theme]); } catch (err) { return `${label} cannot be read: ${err.message}`; }
    if (!/<svg[\s/>]/i.test(data.toString('utf8'))) return `${label} isn't an SVG drawing`;
    // a name that differs only in case is taken too: on macOS and Windows it is the same file
    const taken = (name) => entries.some((e) => e.name.toLowerCase() === name);
    let name = `${base}.svg`;
    for (let i = 2; taken(name); i++) name = `${base}-${i}.svg`;
    entries.push({ name, data, label });
    mark[theme] = name;
  }
  const value = mark.dark ? mark : mark.light;
  out.icons = { ...obj(out.icons), claude: value, ai: value };
  return null;
}

const isText = (buf) => !buf.subarray(0, TEXT_PROBE).includes(0);

// The file, from what gather found and the change keys the person keeps. `name`: the company's, needed only without a
// company file. `findSecrets`: the composer's secret check (parts/agents/src/secretCheck.js). `by`: Agentic Works'
// version. `icon`: the company's, when the person chose one (addIcon). Nothing is written here.
function build({ gathered, keep = [], name, icon = null, findSecrets, by = require('../package.json').version, now = new Date() }) {
  const g = gathered;
  if (!g.json && !(typeof name === 'string' && name.trim())) return { ok: false, error: 'a company file needs a name' };
  if (g.missing && g.missing.length) return { ok: false, error: `${g.missing[0]} is not beside the company file` };
  const out = g.json ? JSON.parse(JSON.stringify(g.json)) : { name: name.trim() };
  for (const at of PERSONAL) {
    const parent = valueAt(out, at.slice(0, -1));
    if (parent !== null && typeof parent === 'object' && !Array.isArray(parent)) delete parent[at[at.length - 1]];
  }
  for (const { key, value } of g.changes) {
    if (!keep.includes(key)) continue;
    setAt(out, key === ACTIVITY_BAR_KEY ? [ACTIVITY_BAR_KEY] : companyField(key), value);
  }
  const was = g.json && Number.isInteger(g.json.version) && g.json.version >= 0 ? g.json.version : 0;
  out.version = was + 1;
  out.published = { at: now.toISOString(), by };
  const entries = [{ name: COMPANY_JSON }];
  for (const f of g.files) {
    let data;
    try { data = fs.readFileSync(f.path); } catch (err) { return { ok: false, error: `${f.name} cannot be read: ${err.message}` }; }
    entries.push({ name: f.name, data, mode: f.mode });   // an executable stays one (a skill's script)
  }
  const bad = icon ? addIcon(out, entries, icon) : null;
  if (bad) return { ok: false, error: bad };
  entries[0].data = Buffer.from(`${JSON.stringify(out, null, 2)}\n`);
  for (const e of entries) {
    if (isText(e.data) && findSecrets(e.data.toString('utf8')).length) return { ok: false, error: `a key or token in ${e.label || e.name}` };
  }
  return { ok: true, buffer: pack(entries), version: out.version };
}

// written beside the target, then renamed in, so a reader never sees half a file; a failure removes the temp file
async function writeOut(buffer, target) {
  const tmp = `${target}.tmp-${randomBytes(6).toString('hex')}`;
  try {
    await fs.promises.writeFile(tmp, buffer);
    await fs.promises.rename(tmp, target);
  } catch (err) {
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

// The activity bar of an install (src/companyChoices.js's installOf), from its VS Code's state (src/activity-bar.py,
// which opens it read-only): { db, bar }, the state database of the profile it is in and the icons on the bar, by the
// company file's names; null when there is no such database or no python3, or it can't be read. An id made at this start
// gets to the disk a moment later: it is looked for during `wait` seconds. Async: the extension host never waits on
// python.
async function readActivityBar({ userDir, id }, { python = 'python3', wait = 5 } = {}) {
  if (!userDir) return null;
  let stdout;
  try {
    ({ stdout } = await execFileAsync(python, ['-I', path.join(__dirname, 'activity-bar.py'), 'read', userDir, id, String(wait)], { encoding: 'utf8', timeout: 10000 }));
  } catch {
    return null;   // no python3, a non-zero exit, or too slow
  }
  try {
    const v = JSON.parse(stdout);
    return v && typeof v.db === 'string' && Array.isArray(v.bar) && v.bar.every((x) => typeof x === 'string') ? { db: v.db, bar: v.bar } : null;
  } catch {
    return null;
  }
}

module.exports = { gather, build, needsIcon, writeOut, readActivityBar, ACTIVITY_BAR_KEY, PATH_FIELDS };
