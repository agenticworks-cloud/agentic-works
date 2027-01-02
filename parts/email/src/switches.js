'use strict';
// The switches of Needs you's rules (note 613): which are off, and what is said of that.

// in the order they are said
const SWITCHES = [
  { rule: 'toYou', setting: 'needsYou.toYou', name: 'email to you from a person' },
];

/** The rules that are off: those whose setting `get` gives as false. */
function offRules(get) {
  return new Set(SWITCHES.filter((s) => get(s.setting) === false).map((s) => s.rule));
}

/** The names of the rules in `off`, in the order they are said. */
function offNames(off) {
  return SWITCHES.filter((s) => off.has(s.rule)).map((s) => s.name);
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
