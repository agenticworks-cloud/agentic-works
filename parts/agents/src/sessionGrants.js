'use strict';
// What the user allowed for the rest of a session, with Always on a card (note 232). The process that asked holds it,
// and no other: the tab keeps a copy, for the next account's process to be given, or the one that a picked Bypass starts
// (note 211). A rule can hold a command line, so it is never saved, shown or written to the output.

const isText = (x) => typeof x === 'string' && x !== '';
const isRule = (r) => !!r && isText(r.toolName) && (r.ruleContent === undefined || typeof r.ruleContent === 'string');
// a rule as settings write it, from Claude Code's suggestion. The backslashes are doubled first: a suggestion can hold
// some already (`data \(old\)`, 2.1.357), and the rule then asks again unless they are doubled too
const ruleText = ({ toolName, ruleContent }) => (ruleContent ? `${toolName}(${ruleContent.replace(/\\/g, '\\\\').replace(/[()]/g, '\\$&')})` : toolName);

/**
 * `grants` with what `updates`, an Always's permission updates, allow for the session: rules that allow, and folders.
 * The rest changes nothing: another destination is in a settings file already, and the mode goes along by what the
 * process says of it (Session.modeSaid). `grants` itself when nothing is new; neither argument is changed. What doesn't
 * have the shape expected is passed over, never thrown: Claude Code waits for the answer to the call just allowed.
 * @param {{ rules: string[], folders: string[] } | null} grants
 * @returns {{ rules: string[], folders: string[] } | null}
 */
function addGrants(grants, updates) {
  const rules = new Set(grants && grants.rules), folders = new Set(grants && grants.folders), had = rules.size + folders.size;
  for (const u of Array.isArray(updates) ? updates : []) {
    if (!u || u.destination !== 'session') continue;
    if (u.type === 'addRules' && u.behavior === 'allow' && Array.isArray(u.rules)) for (const r of u.rules.filter(isRule)) rules.add(ruleText(r));
    else if (u.type === 'addDirectories' && Array.isArray(u.directories)) for (const d of u.directories) if (isText(d)) folders.add(d);
  }
  return rules.size + folders.size === had ? grants : { rules: [...rules], folders: [...folders] };
}

/**
 * The `permissions` a running process is given for `grants` to hold in it (applyFlagSettings), null with nothing
 * granted: those of its launch's `settings`, which the object takes the place of, a pack's deny among them, with the
 * rules and folders after its own. Neither argument is changed: other launches share the settings.
 *
 * Not in the launch's options: a folder there is --add-dir, which also loads its skills, commands, agents and plugins,
 * and a skill's allowed-tools then run without a card; and a rule would be on the command line, which others can read.
 */
function grantedPermissions(grants, settings) {
  if (!grants) return null;
  const had = (settings && settings.permissions) || {}, out = { ...had }, { rules, folders } = grants;
  if (rules.length) out.allow = [...(had.allow || []), ...rules];
  if (folders.length) out.additionalDirectories = [...(had.additionalDirectories || []), ...folders];
  return out;
}

module.exports = { addGrants, grantedPermissions };
