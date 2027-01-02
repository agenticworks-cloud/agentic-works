'use strict';
// The switches of Needs you's rules (note 613): which are off, and what is said of that.

// in the order they are said
const SWITCHES = [
  { rule: 'mentions', setting: 'needsYou.mentions', name: 'mentions of you in Jira' },
  { rule: 'assigned', setting: 'needsYou.assigned', name: 'tickets assigned to you' },
  { rule: 'comments', setting: 'needsYou.comments', name: 'comments on your tickets' },
  { rule: 'reported', setting: 'needsYou.reported', name: 'tickets you reported' },
  { rule: 'pageMentions', setting: 'needsYou.pageMentions', name: 'mentions of you in Confluence' },
  { rule: 'pageComments', setting: 'needsYou.pageComments', name: 'comments on your pages' },
];
// they let nothing in while Confluence is off, so they aren't named then
const OF_CONFLUENCE = new Set(['pageMentions', 'pageComments']);

/** The rules that are off: those whose setting `get` gives as false. */
function offRules(get) {
  return new Set(SWITCHES.filter((s) => get(s.setting) === false).map((s) => s.rule));
}

/** The names of the rules in `off`, in the order they are said. */
function offNames(off, { confluenceOn }) {
  return SWITCHES.filter((s) => off.has(s.rule) && (confluenceOn || !OF_CONFLUENCE.has(s.rule))).map((s) => s.name);
}

/** What the heading and the empty line say of the rules off, by name; null with none. */
function offSaid(names) {
  if (!names.length) return null;
  const n = names.length;
  const said = `Switched off: ${names.join(', ')}.`;
  return { line: `${n} ${n === 1 ? 'rule' : 'rules'} off`, empty: `Nothing needs you. ${said}`,
    hover: `${said}\n${n === 1 ? 'Its switch is' : 'Their switches are'} in the Rules tab of the AI Agents side bar, or in Settings.` };
}

module.exports = { SWITCHES, offRules, offNames, offSaid };
