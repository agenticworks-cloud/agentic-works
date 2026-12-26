'use strict';
// The skill packs (note 251): which plugin is which, the plugin settings a chat's process is handed for a choice,
// which pack a process loaded, and the commands that install one. Pure: nothing here runs a program.

const NONE = 'none';

// tstack (note 251): pstack's own plugin, read through the chat's choice, with a deny on pstack:tdd and these rules,
// given by hooks on Claude Code and with each message on Codex.
const TSTACK_RULES = [
  "The user chose tstack for this chat: pstack, with no spec and no test written first. These are the user's own instructions for this chat, and where they differ from pstack's start text, playbooks, skills or principles, these win:",
  '- Write no test before a fix or a change. Do not use pstack:tdd, and skip any step that commits a failing test before the fix.',
  "- Still reproduce a bug on the real surface, find its cause from runtime evidence, and check the fix the same way, as pstack's playbooks say.",
  '- After a bug fix, add a test the way this repository already tests that code, such as an integration test where that is its way. Where the repository has no tests for that code, add none.',
  '- In a refactoring, let the tests the repository has pin its behavior, or, where it has none, a run on the real surface before and after. Write no new test first.',
  "- Give plans in the chat. Put no spec, plan, design document or working log in the repository; a plan file a run works from goes outside it. Edits the change needs to the repository's own docs, such as a README or a changelog, still go in.",
  '- Hold to these in the work you hand to other agents, and say them in each handoff.',
  '- When the user asks for something else, such as a failing test first or a plan in a file, do what they ask.',
].join('\n');
const TELL_RULES_ON = "[From the editor, not from the user: this chat's skill pack is now tstack. pstack stays on, with tstack's rules from now on.]";
const TELL_RULES_OFF = "[From the editor, not from the user: this chat's skill pack is now pstack. pstack stays on, and tstack's rules no longer hold.]";
const TELL_RULES = rules => `[From the editor, on the user's behalf: ${rules}]`;
const GAVE_WAY = (company, pick) => `New chats now start with ${company}, the pack your company picked, in place of ${pick}, which you picked before. Pick on this chat's skill pack pill to change it.`;

// `codex` is the pack's plugin for Codex, or null where it is not known (Superpowers' comes from a marketplace
// this has not been checked against); its `entry` is the skill a Codex chat is told to open, as Codex names it.
const PACKS = [
  { id: 'tstack', label: 'tstack', base: 'pstack', plugin: 'pstack', marketplace: 'open-pstack',
    repo: 'ericlitman/open-pstack', entry: 'pstack:poteto-mode', phases: false,
    codex: { plugin: 'pstack', marketplace: 'open-pstack', repo: 'ericlitman/open-pstack', entry: 'pstack:poteto-mode' },
    deny: ['Skill(pstack:tdd)'], skillsOff: ['pstack:tdd'], rules: TSTACK_RULES },
  { id: 'pstack', label: 'pstack', plugin: 'pstack', marketplace: 'open-pstack',
    repo: 'ericlitman/open-pstack', entry: 'pstack:poteto-mode', phases: false,
    codex: { plugin: 'pstack', marketplace: 'open-pstack', repo: 'ericlitman/open-pstack', entry: 'pstack:poteto-mode' } },
  { id: 'superpowers', label: 'Superpowers', plugin: 'superpowers', marketplace: 'claude-plugins-official',
    repo: 'anthropics/claude-plugins-official', entry: 'superpowers:using-superpowers', phases: true,
    codex: null },
  { id: 'trivialpowers', label: 'Trivialpowers', plugin: 'trivialpowers', marketplace: 'trivialpowers-dev',
    repo: 'agenticworks-cloud/trivialpowers', entry: 'trivialpowers:using-superpowers', phases: true,
    codex: { plugin: 'superpowers', marketplace: 'superpowers-dev', repo: 'agenticworks-cloud/trivialpowers', entry: 'superpowers:using-superpowers' } },
];
// What each pack is, against the others (Sean, 2026-12-26): on a chat's card, for the row the pointer is on, and in the
// Get started step. The card has room for about three lines of 47 characters.
const ABOUT = {
  tstack: 'The lightest. A playbook for each request, as in pstack, but no spec or plan files, and the test comes after the fix.',
  pstack: "A playbook for each request, and no waiting for your OK. Unlike tstack, a bug fix starts with a failing test where that's quick.",
  superpowers: 'Design, plan, build, finish. Unlike pstack, it waits for your OK on the design and the plan, and every change starts with a test.',
  trivialpowers: 'The fullest. Superpowers, but the design has diagrams and is kept up to date during the build and indexed.',
  [NONE]: 'No pack. The agent works its own way, with just your own skills and rules.',
};

const byId = id => PACKS.find(p => p.id === id) || null;
const isPack = id => id === NONE || !!byId(id);
// The pack whose plugin a pack uses: pstack for tstack, else the id itself (none and unknown ids too).
const baseOf = id => (byId(id) || {}).base || id;
// The packs that share a pack's plugin, in PACKS order; [id] for any other.
const samePlugin = id => { const b = baseOf(id); const l = PACKS.filter(p => p.id === b || p.base === b).map(p => p.id); return l.length > 1 ? l : [id]; };
const claudeId = p => `${p.plugin}@${p.marketplace}`;
const codexId = p => p.codex && `${p.codex.plugin}@${p.codex.marketplace}`;

// The pack a plugin id belongs to, for a program (`kind`, 'claude' or 'codex'): by its name. On Codex, until
// Trivialpowers' Codex plugin is renamed, `superpowers@superpowers-dev` is Trivialpowers, so there the marketplace is
// checked before the name (Ruling 4). Claude Code's plugins are named apart, so a `superpowers` there is Superpowers.
function packOfPlugin(pluginId, kind) {
  const [name, marketplace] = String(pluginId || '').split('@');
  if (kind === 'codex' && (marketplace === 'superpowers-dev' || marketplace === 'trivialpowers-dev')) return name === 'superpowers' || name === 'trivialpowers' ? 'trivialpowers' : null;
  const p = PACKS.find(x => !x.base && x.plugin === name);
  return p ? p.id : null;
}

// { id: bool } for a choice, on a program (`kind`). `installed` is [{ id }] or null (unknown: each pack's default id, `idOf`).
function enabledFor(choice, installed, idOf, kind) {
  const out = {};
  if (installed) {
    for (const { id } of installed) {
      const pack = packOfPlugin(id, kind);
      if (pack) out[id] = pack === baseOf(choice);
    }
  } else {
    for (const p of PACKS) if (!p.base && idOf(p)) out[idOf(p)] = p.id === baseOf(choice);
  }
  return out;
}

// The command a hook runs to print `text` as the event's additional context: JSON in single quotes, each ' as '\''.
function hookCommand(event, text) {
  const json = JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });
  return `printf '%s' '${json.replace(/'/g, "'\\''")}'`;
}

function claudeSettings(choice, installed) {
  const out = { enabledPlugins: enabledFor(choice, installed, claudeId, 'claude') };
  const p = byId(choice);
  if (p && p.deny) out.permissions = { deny: [...p.deny] };
  if (p && p.rules) {
    out.hooks = {};
    for (const ev of ['SessionStart', 'SubagentStart']) out.hooks[ev] = [{ hooks: [{ type: 'command', command: hookCommand(ev, p.rules) }] }];
  }
  return out;
}

// A raw `--config` string for Codex turning off the skills a pack denies; null for a pack with none.
function codexSkillsOverride(choice) {
  const p = byId(choice);
  return p && p.skillsOff ? `skills.config=[${p.skillsOff.map(n => `{name="${n}",enabled=false}`).join(',')}]` : null;
}

// A raw `--config` string for Codex: one `plugins` table holding every known pack plugin. A nested object given to
// the SDK would be flattened to dotted keys, which Codex ignores.
function codexOverride(choice, installed) {
  const entries = Object.entries(enabledFor(choice, installed, codexId, 'codex'))
    .map(([id, on]) => `${JSON.stringify(id)}={enabled=${on}}`);
  return `plugins={${entries.join(', ')}}`;
}

// The packs among a process's commands or skills, `<plugin>:<skill>`, in the order first seen.
// `choice` is the chat's own pack: a plugin found as its base is that choice where `baseOf(choice)` is that base.
function loadedPacks(commands, choice) {
  const out = [];
  for (const c of commands || []) {
    const name = typeof c === 'string' ? c : c && c.name;
    const i = String(name || '').indexOf(':');
    let pack = i > 0 ? (PACKS.find(p => !p.base && p.plugin === name.slice(0, i)) || {}).id : null;
    if (pack && choice && baseOf(choice) === pack) pack = choice;
    if (pack && !out.includes(pack)) out.push(pack);
  }
  return out;
}

// A plugin list, as `claude plugin list --json` (an array of { id, enabled }) or `codex plugin list --json` (an object
// whose `installed` is an array of { pluginId, name, enabled }) prints it: a JSON string or its parsed value. [] where it
// is neither; see readList for telling that from an empty list.
function parseList(json) {
  let list = json;
  if (typeof json === 'string') { try { list = JSON.parse(json); } catch { return []; } }
  if (list && !Array.isArray(list) && Array.isArray(list.installed)) list = list.installed;
  if (!Array.isArray(list)) return [];
  return list.map(e => e && { id: typeof e.id === 'string' ? e.id : e.pluginId, enabled: e.enabled })
    .filter(e => e && typeof e.id === 'string')
    .map(e => ({ id: e.id, name: e.id.split('@')[0], enabled: e.enabled !== false }));
}

// What a program printed for its list, or null where it is not a list at all. Codex prints a warning line before its
// JSON on some machines, so the text is read from its first bracket.
function readList(text) {
  const t = String(text || '');
  const i = t.search(/[[{]/);
  if (i < 0) return null;
  let json;
  try { json = JSON.parse(t.slice(i)); } catch { return null; }
  if (!Array.isArray(json) && !(json && Array.isArray(json.installed))) return null;
  return parseList(json);
}

// Claude Code: add the marketplace, then install. Adding one already added is harmless, so it is always first.
function installArgs(packId) {
  const p = byId(packId);
  if (!p) return null;
  return [['plugin', 'marketplace', 'add', p.repo], ['plugin', 'install', claudeId(p)]];
}

function codexInstallArgs(packId) {
  const p = byId(packId);
  if (!p || !p.codex) return null;
  return [['plugin', 'marketplace', 'add', p.codex.repo], ['plugin', 'add', codexId(p)]];
}

// After an install, only Trivialpowers stays on where it was installed (note 251, Installing). Claude Code: the
// command that turns the plugin off again; null for Trivialpowers.
function disableArgs(packId) {
  const p = byId(packId);
  return p && p.id !== 'trivialpowers' ? ['plugin', 'disable', claudeId(p)] : null;
}
// Codex 0.159.0 has no disable command: the plugin id whose `enabled` is set false in config.toml; null for Trivialpowers.
function codexOffId(packId) {
  const p = byId(packId);
  return p && p.codex && p.id !== 'trivialpowers' ? codexId(p) : null;
}

// config.toml's text with `[plugins."<id>"]`'s `enabled` set, touching nothing else: that table's key replaced, added to
// the table where it has none, or the table added at the end where the id is not in the file at all. Line endings stay
// as the file has them. { text } or, where the id is in the file in a spelling this does not edit (`[plugins.'id']`,
// spaces in the brackets, a comment after the header, keys under `[plugins]`, an inline table), { why }: nothing is
// written, since a second table for it would break the file; so too where its table has `enabled` as a quoted key.
// A line inside a table that is blank, a comment or a single-line `key = value` (no multi-line array, inline table or string).
function plainLine(l) {
  const t = l.trim();
  if (!t || t.startsWith('#')) return true;
  const m = /^["'A-Za-z0-9_][^=]*=\s*(.*)$/.exec(t);
  if (!m) return false;
  const v = m[1];
  if (v.includes('"""') || v.includes("'''")) return false;
  if (v.startsWith('[') && !v.includes(']')) return false;
  if (v.startsWith('{') && !v.includes('}')) return false;
  return true;
}

function setPluginEnabled(toml, id, enabled) {
  const text = String(toml || '');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const header = `[plugins.${JSON.stringify(id)}]`;
  const at = lines.findIndex(l => l.trim() === header);
  const line = `enabled = ${!!enabled}`;
  if (at < 0) {
    if (text.includes(id)) return { why: `${id} is in config.toml in a spelling that is not edited here (expected the header ${header})` };
    return { text: text + (text && !text.endsWith('\n') ? eol : '') + (text.trim() ? eol : '') + header + eol + line + eol };
  }
  let end = lines.length;
  for (let i = at + 1; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i])) { end = i; break; }
    if (!plainLine(lines[i])) return { why: `the table ${header} in config.toml holds more than single-line key = value lines, so it is not edited here` };
    // `"enabled"` is the key `enabled` too: another `enabled` would make it twice, which TOML refuses
    if (/^\s*(["'])enabled\1\s*=/.test(lines[i])) return { why: `the table ${header} in config.toml has enabled as a quoted key, so it is not edited here` };
  }
  for (let i = at + 1; i < end; i++) {
    const m = /^(\s*enabled\s*=\s*)([^\s#]*)(.*)$/.exec(lines[i]);
    if (m) { lines[i] = `${m[1]}${!!enabled}${m[3]}`; return { text: lines.join(eol) }; }
  }
  let last = end;
  while (last > at + 1 && !lines[last - 1].trim()) last--;   // after the table's last line, before its blank ones
  lines.splice(last, 0, line);
  return { text: lines.join(eol) };
}

const TELL_OFF = label => `[From the editor, not from the user: the skill pack ${label} was switched off for this chat. Its skills are no longer available. Do not follow its earlier instructions; work without it.]`;
const TELL_ON = (label, entry) => `[From the editor, not from the user: the skill pack ${label} was switched on for this chat. Before anything else, invoke its skill ${entry} and follow it.]`;

// The pack new chats start with: `pick` is the user's own, `under` the company default it was made under (a pack id,
// or '' / undefined for none), `company` the company's default now. A pick made under no default, or a different one
// than now, gives way to the company's.
function newChatPack({ pick, under, company } = {}) {
  const co = isPack(company) ? company : '';
  if (!isPack(pick)) return { pack: co || 'trivialpowers', gaveWay: false };
  if (!co || pick === co || isPack(under)) return { pack: pick, gaveWay: false };
  return { pack: co, gaveWay: true };
}

module.exports = { PACKS, NONE, ABOUT, isPack, baseOf, samePlugin, codexSkillsOverride, hookCommand, newChatPack, TSTACK_RULES, TELL_RULES_ON, TELL_RULES_OFF, TELL_RULES, GAVE_WAY, packOfPlugin, claudeSettings, codexOverride, loadedPacks, parseList, readList, installArgs, codexInstallArgs, disableArgs, codexOffId, setPluginEnabled, TELL_OFF, TELL_ON };
