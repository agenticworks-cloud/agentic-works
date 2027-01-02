'use strict';
// The lines of the Rules tab (note 613): the rules by which code puts something in Needs you in Teams, Email, Jira,
// Confluence and Repos, and those that the small models go by, each with what switches it. The rows, what a switch
// writes and the page of each of the code's rules are all made from the one table here. Pure: explorer.js reads the
// files and hands them over, extension.js writes and opens.

const Topic = require('./topic');
const NeedsRule = require('./needsRule');
const TodoTime = require('./todoTime');
const TodoOffer = require('./todoOffer');

const TEAMS = 'agenticWorks.teams.enabled', EMAIL = 'agenticWorks.email.enabled', JIRA = 'agenticWorks.jira.enabled';
const CONFLUENCE = 'jira.confluence.enabled', REPOS = 'agenticWorks.repos.enabled', PRS = 'agenticWorks.pullRequests.enabled';
// until when, where two lines or more say the same; and what the filter (note 610) adds to that, while it is on
const MAIL = 'You answer or clear it, or it leaves the Inbox', PAGE = 'You comment on the page, or clear it.';
const ON = `; with "${NeedsRule.FILTER_NAME}" on, also`, NOTHING = `${ON} when it asks nothing of you.`;

const under = (heading, needs, lines) => lines.map((l) => ({ heading, needs, ...l }));

/**
 * The lines, in the order they show, each while none of the settings it `needs` is false. One of the code's has what it
 * `letsIn` and `until` when (a short form of note 610), one of the model's what it `says` (with a `name`, a short form
 * of its setting's description). `setting` is what its switch writes, the other way round with `flip`; '' where the
 * switch is in the rule's file (writeFor), or there is none. `name` is '' for a rule in words, which goes by its text.
 * `hangsOn`: the line it does nothing without. `also`: one more sentence.
 */
const LINES = [
  ...under('Topic', [], [
    { id: 'topic', name: "Names each tab's work", setting: Topic.SETTING,
      says: "Name each tab's topic, the few words on its working line, with a small model in the background.\nOff, no tab names or shows one." },
    { id: 'topic.tab', name: '', setting: '', says: "This tab's own rule for its topics.", hangsOn: 'topic' },
    { id: 'topic.company', name: '', setting: 'agents.topic.companyRule', says: "The company's rule for each tab's topics.", hangsOn: 'topic' },
  ]),
  ...under('To-dos', [], [   // the list at the top of the side bar (note 290)
    { id: 'todo.alerts', name: 'Alerts for to-dos that say when', setting: TodoTime.SETTING,
      says: 'Set an alert for each to-do that says when, such as "check PR 12 in 1 day".\nOff, no to-do is read and there is no bell.' },
    { id: 'todo.offers', name: 'Offers a to-do under an answer', setting: TodoOffer.SETTING, hangsOn: 'todo.alerts',
      says: 'Offer a to-do under an answer that leaves you something to do later, such as "check again in a day".\nOff, no answer is read for this.' },
  ]),
  ...under('Needs you in Teams', [TEAMS], [
    { id: 'teams.oneToOne', name: 'One-to-one chats', setting: 'teams.needsYou.oneToOne', letsIn: 'The other person wrote last.',
      until: `You answer or clear it${ON} once you have read it and it asks nothing of you.` },
    { id: 'teams.groupMentions', name: '@mentions of you in group chats', setting: 'teams.needsYou.groupMentions',
      letsIn: 'Someone @mentions you, or quotes a message of yours.', until: `You answer or clear it${NOTHING}` },
    { id: 'teams.everyMessage', name: 'Every new message in group chats', setting: 'teams.needsYou.mentionsOnly', flip: true,
      letsIn: 'Anyone writes.', until: `You read, answer or clear it${NOTHING}` },
    { id: 'teams.channelMentions', name: '@mentions of you in channels', setting: 'teams.needsYou.channelMentions',
      letsIn: 'Someone @mentions you, or quotes a message of yours.',
      until: `You reply in its thread, post in the channel or clear it${NOTHING}`,
      also: 'Channels must be on in Teams as well.' },
  ]),
  ...under('Needs you in Email', [EMAIL, TEAMS], [   // Email signs in through Teams
    { id: 'email.toYou', name: 'Email to you from a person', setting: 'email.needsYou.toYou',
      letsIn: 'You are in To, and a person sent it: not a list, an invite or a no-reply address.', until: MAIL + NOTHING },
    { id: 'email.picked', name: 'Emails like ones you picked', setting: '', whose: 'yours',
      letsIn: 'The same sender and subject as an email you added a rule from.', until: `${MAIL}.`, also: 'A click lists them, to take one off.' },
  ]),
  ...under('Needs you in Jira', [JIRA], [
    { id: 'jira.mentions', name: 'Mentions of you', setting: 'jira.needsYou.mentions',
      letsIn: 'An @mention in a comment or a description.', until: 'You comment, or clear it.' },
    { id: 'jira.assigned', name: 'Tickets assigned to you', setting: 'jira.needsYou.assigned',
      letsIn: 'Someone else assigns one to you.', until: 'You change the ticket, comment on it or clear it, or it goes to someone else.' },
    { id: 'jira.comments', name: 'Comments on your tickets', setting: 'jira.needsYou.comments',
      letsIn: 'Someone else comments on a ticket assigned to you.', until: 'You comment or clear it, or it goes to someone else.' },
    { id: 'jira.reported', name: 'Tickets you reported', setting: 'jira.needsYou.reported',
      letsIn: 'Someone else comments on one, or it is closed by anyone but you.',
      until: 'You comment or clear it; a close goes with any change of yours too, or its reopening.' },
  ]),
  ...under('Needs you in Confluence', [JIRA, CONFLUENCE], [
    { id: 'confluence.mentions', name: 'Mentions of you', setting: 'jira.needsYou.pageMentions', letsIn: 'An @mention on a page or in a comment.', until: PAGE },
    { id: 'confluence.comments', name: 'Comments on your pages', setting: 'jira.needsYou.pageComments',
      letsIn: 'Someone else comments on a page you created.', until: PAGE },
  ]),
  ...under('Needs you in Repos', [REPOS, PRS], [   // the PRs part makes the list, the Repos part draws it
    { id: 'repos.reviews', name: 'Reviews asked of you', setting: 'pullRequests.needsYou.reviews',
      letsIn: 'A pull request asks for your review by name.', until: 'You review or clear it, or it is merged or closed, or no longer asks you.',
      also: 'One that asks a team of yours is only in Review requests.' },
    { id: 'repos.yours', name: 'Your own PRs that need you', setting: 'pullRequests.needsYou.yours',
      letsIn: 'One of yours has a conflict, failed CI, changes requested or a branch to update, or can be merged.',
      until: 'There is nothing left for you to do on it, or you clear it, or hide it in the PRs tab.' },
  ]),
  ...under('Then, in Teams and Email', [TEAMS], [
    { id: 'tldr', name: 'A TL;DR on each row', setting: NeedsRule.TLDR_SETTING,
      says: 'Make a TL;DR of each chat and email in Needs you before you ask.\nOff, nothing is read or run for it.' },
    // (its id is from Not for you, the list such rows were in until 2026-12-31: note 610)
    { id: 'notForYou', name: NeedsRule.FILTER_NAME, setting: NeedsRule.FILTER_SETTING, hangsOn: 'tldr',
      says: 'Take what asks nothing of you out of Needs you: it stays in your chats, channels and Inbox.\nOff, nothing is judged and every row stays in Needs you.' },
    { id: 'words.own', name: '', setting: '', says: 'Your own rule for Needs you.', hangsOn: 'tldr' },
    { id: 'words.company', name: '', setting: 'agents.needsYouTldr.companyRule', says: "The company's rule for Needs you.", hangsOn: 'tldr' },
  ]),
];
const lineOf = (id) => LINES.find((l) => l.id === id);
const TAB = 'topic.tab:';   // with the tab's id, which line of it a row is

/** A topic's rule as its line has it: its text, and the most words it lets a topic have. */
const topicText = (r) => (r.rule ? r.rule + (r.words ? ` · up to ${r.words} words` : '') : `Topics of up to ${r.words} words`);

/** The user's own rule for Needs you as its line has it; what isn't used of it comes first, as the row cuts the end. */
function ownText(own) {
  if (!own) return 'None yet. Tell any tab what matters to you, or click to write it.';
  if (own.error) return `It can't be read, so it isn't used: ${own.error}`;
  const most = `${NeedsRule.MAX_RULE.toLocaleString('en-US')} characters`;
  if (!own.rule) return `Its first line has more than ${most}, so none of it is used.`;
  return (own.over ? `Only what fits in ${most} is used: ` : '') + own.rule;
}

/**
 * What each rule in words there is adds to its line in the table, by that line's id: `text`, `whose` and more.
 * `unused`: no part of it is used, as its text says.
 */
function inWords({ own, tab, company }) {
  const out = { 'words.own': { text: ownText(own), whose: 'yours', ...(own && !own.error ? { on: !own.off, unused: !own.rule } : {}) } };
  if (tab && tab.rule) {
    out['topic.tab'] = { id: TAB + tab.id, text: topicText(tab.rule), whose: 'this tab', on: !tab.rule.off, also: tab.title ? `This tab: ${tab.title}` : '' };
  }
  if (company && company.topic) out['topic.company'] = { text: topicText(company.topic), whose: company.name };
  if (company && company.needsYou) out['words.company'] = { text: company.needsYou.rule, whose: company.name };
  return out;
}

/**
 * The rows the page shows: `{ heading, by: 'code' | 'AI' }` before the lines under it, and for each line
 * `{ id, name, hover, whose, on?, held? }`. `whose`: 'yours', the company's name, 'this tab', or '' for Agentic Works'
 * own. No `on`: it has no switch. `held`: the name of the line it hangs on, while that one is off; its own `on` stays.
 * `get` gives a setting's value by its whole key; `own` is the user's own rule (NeedsRule.ownRule), `tab` the one in
 * front with its rule (Topic.readRule), `company` what company.js reads, if anything.
 * @param {{ get: (key: string) => any, own: object | null,
 *   tab: { id: string, title: string, rule: object | null } | null,
 *   company?: { name: string, topic: object | null, needsYou: object | null } | null }} o
 */
function rows({ get, own, tab, company }) {
  const out = [], words = inWords({ own, tab, company });
  const isOn = (l) => (get(l.setting) === false) === !!l.flip;   // a setting switches off only at false
  let heading = '';
  for (const line of LINES) {
    const l = { ...line, ...words[line.id] };
    if (!(l.name || l.text) || l.needs.some((key) => get(key) === false)) continue;
    if (l.heading !== heading) { heading = l.heading; out.push({ heading, by: l.letsIn ? 'code' : 'AI' }); }
    const on = l.setting ? isOn(l) : l.on, over = lineOf(l.hangsOn), held = over && !isOn(over) ? over.name : '', judge = lineOf('notForYou');
    const hover = l.letsIn ? [`Lets in: ${l.letsIn}`, `Until: ${l.until}`] : [l.says];
    if (l.name) hover.unshift(l.name);   // whole there, as a narrow sidebar, or a wide font, cuts it on the row
    if (l.also) hover.push(l.also);
    if (held) hover.push(`Switch on "${held}" first.`);
    else if (l.hangsOn === judge.hangsOn && on && !l.unused && !isOn(judge)) hover.push(`With "${judge.name}" off, it only shapes the TL;DR.`);
    if (l.text) hover.push('', l.text);   // last, as it may be long
    out.push({ id: l.id, name: (l.name || l.text).replace(/\s+/g, ' '), hover: hover.join('\n'), whose: l.whose || '',
      ...(on === undefined ? {} : { on }), ...(held ? { held } : {}) });
  }
  return out;
}

/**
 * What a line's switch writes, by its id: `{ setting, value }`, or the file its rule is in, `{ file: 'own' }` or
 * `{ file: 'tab', tab }` with the tab's id. null for a line with no switch, and for anything that is no line's id.
 */
function writeFor(id, on) {
  if (id === 'words.own') return { file: 'own' };
  if (typeof id === 'string' && id.startsWith(TAB) && id !== TAB) return { file: 'tab', tab: id.slice(TAB.length) };
  const l = lineOf(id);
  return l && l.setting ? { setting: l.setting, value: on !== !!l.flip } : null;
}

// ---- a page for each of the code's rules: a read-only document of the extension's own scheme, as the topic's and
// Needs you's are. One each, since a page that opens rendered can't be opened at a line of it
const CODE = LINES.filter((l) => l.letsIn && l.setting);
/** The address of a line's page; '' for one that has none. */
function codeRuleDoc(id) { return CODE.some((l) => l.id === id) ? `${Topic.RULE_SCHEME}:/needs-you-code/${id}.md` : ''; }
/** What the page at an address says; '' for an address that is no such page's. */
function codeRule(address) {
  const l = CODE.find((x) => codeRuleDoc(x.id) === address);
  if (!l) return '';
  const setting = l.flip ? `. It comes switched off. Its setting, \`${l.setting}\`, is the other way round: on there is off here.` : `, and its setting is \`${l.setting}\`.`;
  return `# ${l.name}\n\n${l.heading}: one of the rules that code goes by, not a model.\n\n`
    + `- **Lets in:** ${l.letsIn}\n- **Until:** ${l.until}\n\n${l.also ? l.also + '\n\n' : ''}`
    + `Its switch is in the Rules tab of the AI Agents side bar${setting} Switched off, it puts nothing in Needs you. `
    + 'Nothing is marked read or cleared, and what still waits for you is back once it is on again.\n';
}

module.exports = { LINES, rows, writeFor, codeRuleDoc, codeRule };
