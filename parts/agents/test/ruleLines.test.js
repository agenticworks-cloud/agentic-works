'use strict';
process.exitCode = 1;
// The lines of the Rules tab (note 613): the rows made from the one table of them, what each line's switch writes, and
// the page of each rule that code goes by.
const assert = require('assert');
const Topic = require('../src/topic'), NeedsRule = require('../src/needsRule'), TodoTime = require('../src/todoTime'), TodoOffer = require('../src/todoOffer');
const { LINES, rows, writeFor, codeRuleDoc, codeRule } = require('../src/ruleLines');

const TAB = 'tab-a';
const get = (o = {}) => (key) => o[key], own = { rule: 'File shares from Kim\nmatter to me.', over: false };
const company = { name: 'Acme', topic: { rule: 'Name it after the ticket.', words: 8 }, needsYou: { rule: 'All-hands mail is an announcement.' } };
const tab = { id: TAB, title: 'works', rule: { rule: 'Use the session name.', words: 0 } };
const all = (set, o) => rows({ get: get(set), own, tab, company, ...o });
const one = (id, set, o) => all(set, o).find((r) => r.id === id);

// ---- the rows, each under its heading, with every switch as it comes
assert.deepStrictEqual(all().map((r) => (r.heading ? `# ${r.heading} (${r.by})` : [r.name, r.whose, r.on].join('|'))), [
  '# Topic (AI)', "Names each tab's work||true", 'Use the session name.|this tab|true', 'Name it after the ticket. · up to 8 words|Acme|true',
  '# To-dos (AI)', 'Alerts for to-dos that say when||true', 'Offers a to-do under an answer||true',
  '# Needs you in Teams (code)', 'One-to-one chats||true', '@mentions of you in group chats||true', 'Every new message in group chats||false', '@mentions of you in channels||true',
  '# Needs you in Email (code)', 'Email to you from a person||true', 'Emails like ones you picked|yours|',
  '# Needs you in Jira (code)', 'Mentions of you||true', 'Tickets assigned to you||true', 'Comments on your tickets||true', 'Tickets you reported||true',
  '# Needs you in Confluence (code)', 'Mentions of you||true', 'Comments on your pages||true',
  '# Needs you in Repos (code)', 'Reviews asked of you||true', 'Your own PRs that need you||true',
  '# Then, in Teams and Email (AI)', 'A TL;DR on each row||true', 'What asks nothing leaves Needs you||true', 'File shares from Kim matter to me.|yours|true', 'All-hands mail is an announcement.|Acme|true']);
assert.deepStrictEqual(all().filter((r) => r.id).map((r) => r.id), ['topic', 'topic.tab:' + TAB, 'topic.company', 'todo.alerts', 'todo.offers',
  'teams.oneToOne', 'teams.groupMentions', 'teams.everyMessage', 'teams.channelMentions', 'email.toYou', 'email.picked',
  'jira.mentions', 'jira.assigned', 'jira.comments', 'jira.reported', 'confluence.mentions', 'confluence.comments',
  'repos.reviews', 'repos.yours', 'tldr', 'notForYou', 'words.own', 'words.company']);
// what a row has, and nothing more: no switch is no `on`, and `held` is there only while it is
assert.deepStrictEqual([all()[0], Object.keys(one('topic')), Object.keys(one('email.picked'))], [{ heading: 'Topic', by: 'AI' }, ['id', 'name', 'hover', 'whose', 'on'], ['id', 'name', 'hover', 'whose']]);
assert.strictEqual(one('topic').whose, '', "Agentic Works' own");

// ---- a switch reads and writes its own setting, no neighbour's
for (const l of LINES.filter((x) => x.setting)) {
  const to = writeFor(l.id, false);
  assert.deepStrictEqual([to, writeFor(l.id, true)], [{ setting: l.setting, value: !!l.flip }, { setting: l.setting, value: !l.flip }], l.id);
  const now = all({ [l.setting]: false }), changed = now.filter((r) => r.id && r.on !== one(r.id).on).map((r) => r.id);
  assert.deepStrictEqual(changed, [l.id], l.id);
}
assert.deepStrictEqual(LINES.filter((l) => l.setting).map((l) => [l.id, l.setting + (l.flip ? ' (flipped)' : '')].join(' ')), [
  'topic agents.topic.enabled', 'topic.company agents.topic.companyRule',
  'todo.alerts agents.todoAlerts.enabled', 'todo.offers agents.todoOffers.enabled',
  'teams.oneToOne teams.needsYou.oneToOne', 'teams.groupMentions teams.needsYou.groupMentions',
  'teams.everyMessage teams.needsYou.mentionsOnly (flipped)', 'teams.channelMentions teams.needsYou.channelMentions',
  'email.toYou email.needsYou.toYou',
  'jira.mentions jira.needsYou.mentions', 'jira.assigned jira.needsYou.assigned', 'jira.comments jira.needsYou.comments', 'jira.reported jira.needsYou.reported',
  'confluence.mentions jira.needsYou.pageMentions', 'confluence.comments jira.needsYou.pageComments',
  'repos.reviews pullRequests.needsYou.reviews', 'repos.yours pullRequests.needsYou.yours',
  'tldr agents.needsYouTldr.enabled', 'notForYou agents.needsYouFilter.enabled', 'words.company agents.needsYouTldr.companyRule']);
assert.deepStrictEqual([writeFor('words.own', false), writeFor('topic.tab:' + TAB, false)], [{ file: 'own' }, { file: 'tab', tab: TAB }]);
for (const id of ['email.picked', 'teams', '', undefined, 'constructor']) assert.strictEqual(writeFor(id, true), null, String(id));
for (const id of [null, 3, {}, ['topic'], 'topic.tab', 'topic.tab:', 'agents.topic.enabled', 'teams.needsYou.oneToOne', Topic.DEFAULT_RULE]) assert.strictEqual(writeFor(id, true), null, JSON.stringify(id));
// off only at `false`: with any other value there, of a wrong type too, each line is as it comes
for (const odd of ['no', 'false', 0, null, '', {}]) assert.deepStrictEqual(rows({ get: () => odd, own, tab, company }), all(), JSON.stringify(odd));

// ---- what hangs on a line that is off is held, keeps its own state and says which to switch on
assert.deepStrictEqual(all({ 'agents.needsYouTldr.enabled': false }).filter((r) => r.held).map((r) => [r.id, r.on, r.held]),
  ['notForYou', 'words.own', 'words.company'].map((id) => [id, true, 'A TL;DR on each row']));
assert.deepStrictEqual(all({ 'agents.topic.enabled': false }).filter((r) => r.held).map((r) => r.id), ['topic.tab:' + TAB, 'topic.company']);
// an offer comes with its alert (note 290)
assert.deepStrictEqual(all({ 'agents.todoAlerts.enabled': false }).filter((r) => r.held).map((r) => [r.id, r.on, r.held]), [['todo.offers', true, 'Alerts for to-dos that say when']]);
assert.match(one('words.own', { 'agents.needsYouTldr.enabled': false }).hover, /Switch on "A TL;DR on each row" first\./);
assert.match(one('words.own', { 'agents.needsYouFilter.enabled': false }).hover, /only shapes the TL;DR/);
assert.ok(!one('words.own').held && !/only shapes/.test(one('words.own').hover));
{
  const FIRST = 'Switch on "A TL;DR on each row" first.', TLDR = { 'agents.needsYouTldr.enabled': false }, FILTER = { 'agents.needsYouFilter.enabled': false };
  assert.match(one('topic.company', { 'agents.topic.enabled': false }).hover, /Switch on "Names each tab's work" first\./);
  assert.ok(!all().some((r) => r.held || /Switch on/.test(r.hover)), 'nothing is, with every switch as it comes');
  // held with its own switch off too, and with no switch at all
  assert.deepStrictEqual([one('notForYou', { ...TLDR, ...FILTER }).on, one('words.own', TLDR, { own: { ...own, off: true } }).on], [false, false]);
  for (const o of [null, { error: 'EACCES' }]) { const r = one('words.own', TLDR, { own: o }); assert.deepStrictEqual([r.held, 'on' in r, r.hover.includes(FIRST)], ['A TL;DR on each row', false, true]); }
  // with the filter alone off, a rule in words that is on only shapes the TL;DR; the other lines say nothing of it
  const shapes = (set, o) => all(set, o).filter((r) => /only shapes the TL;DR/.test(r.hover)).map((r) => r.id);
  assert.deepStrictEqual(shapes(FILTER), ['words.own', 'words.company']);
  assert.deepStrictEqual([shapes({ ...FILTER, ...TLDR }), shapes({ ...FILTER, 'agents.needsYouTldr.companyRule': false }, { own: { ...own, off: true } }), shapes(FILTER, { own: null })], [[], [], ['words.company']],
    'nor one that is held, off or not there');
  assert.deepStrictEqual([{ rule: '', over: true }, { ...own, over: true }].map((o) => shapes(FILTER, { own: o })), [['words.company'], ['words.own', 'words.company']],
    'nor his own while none of it is used; one used in part does');
  // each of the two sentences in its place: after what the line says, then a blank line and the rule's own text
  assert.strictEqual(one('words.own', TLDR).hover, 'Your own rule for Needs you.\nSwitch on "A TL;DR on each row" first.\n\nFile shares from Kim\nmatter to me.');
  assert.strictEqual(one('words.company', FILTER).hover, 'The company\'s rule for Needs you.\nWith "What asks nothing leaves Needs you" off, it only shapes the TL;DR.\n\nAll-hands mail is an announcement.');
}

// ---- a line shows only where it does something
const heads = (set) => all(set).filter((r) => r.heading).map((r) => r.heading.replace('Needs you in ', ''));
assert.deepStrictEqual(heads({ 'agenticWorks.teams.enabled': false }), ['Topic', 'To-dos', 'Jira', 'Confluence', 'Repos'], 'Email signs in through Teams');
assert.deepStrictEqual(heads({ 'agenticWorks.email.enabled': false }), ['Topic', 'To-dos', 'Teams', 'Jira', 'Confluence', 'Repos', 'Then, in Teams and Email']);
assert.deepStrictEqual(heads({ 'agenticWorks.jira.enabled': false }), ['Topic', 'To-dos', 'Teams', 'Email', 'Repos', 'Then, in Teams and Email']);
assert.ok(!heads({ 'jira.confluence.enabled': false }).includes('Confluence'));
assert.deepStrictEqual(heads({ 'jira.confluence.enabled': false }), ['Topic', 'To-dos', 'Teams', 'Email', 'Jira', 'Repos', 'Then, in Teams and Email']);
// the PRs part makes Repos' list and the Repos part draws it: with either off there is none
for (const part of ['repos', 'pullRequests']) assert.deepStrictEqual(heads({ [`agenticWorks.${part}.enabled`]: false }), ['Topic', 'To-dos', 'Teams', 'Email', 'Jira', 'Confluence', 'Then, in Teams and Email'], part);
// a rule in words only while there is one, but for his own, which says how to write one
const inWords = (o) => all({}, o).filter((r) => r.whose && r.id !== 'email.picked').map((r) => [r.id, r.name, r.whose, r.on]);
const NONE = ['words.own', 'None yet. Tell any tab what matters to you, or click to write it.', 'yours', undefined];
assert.deepStrictEqual(inWords({ own: null, tab: null, company: null }), [NONE]);
assert.deepStrictEqual(inWords({ own: null, tab: { id: TAB, title: 'works', rule: null }, company: { name: 'Acme', topic: null, needsYou: null } }), [NONE], 'a tab and a company with none');
assert.deepStrictEqual(inWords({ own: null, tab: null, company: { ...company, topic: null } }), [NONE, ['words.company', 'All-hands mail is an announcement.', 'Acme', true]]);
assert.deepStrictEqual(inWords({ own: null, tab: null, company: { ...company, needsYou: null } }), [['topic.company', 'Name it after the ticket. · up to 8 words', 'Acme', true], NONE]);

// ---- the rules in words: on or off, their text on one line and whole on the hover
assert.deepStrictEqual([one('words.own', {}, { own: { ...own, off: true } }).on, one('topic.tab:' + TAB, {}, { tab: { ...tab, rule: { ...tab.rule, off: true } } }).on], [false, false]);
assert.ok(one('words.own').hover.endsWith('\n\nFile shares from Kim\nmatter to me.'), one('words.own').hover);
assert.ok(one('topic.company').hover.endsWith('\n\nName it after the ticket. · up to 8 words'));
assert.strictEqual(one('topic.tab:' + TAB, {}, { tab: { ...tab, rule: { rule: '', words: 12 } } }).name, 'Topics of up to 12 words', 'a limit alone');
{
  // his own, not used whole or not at all: that comes before its text, which the row cuts
  const said = (o) => { const r = one('words.own', {}, { own: o }); assert.ok(r.hover.endsWith('\n\n' + r.name), r.hover); return [r.name, r.whose, r.on]; };
  assert.deepStrictEqual(said(null), NONE.slice(1));
  assert.deepStrictEqual(said({ rule: 'Lunch invites never do.', over: true }), ['Only what fits in 1,000 characters is used: Lunch invites never do.', 'yours', true]);
  assert.deepStrictEqual(said({ rule: '', over: true, off: true }), ['Its first line has more than 1,000 characters, so none of it is used.', 'yours', false]);
  assert.deepStrictEqual(said({ error: 'EACCES: permission denied' }), ["It can't be read, so it isn't used: EACCES: permission denied", 'yours', undefined]);
  // the number is English on a German machine too, which writes 1.000 unless a language is named
  const written = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (language, o) { return written.call(this, language || 'de-DE', o); };
  try { assert.match(said({ rule: '', over: true })[0], / 1,000 characters,/); } finally { Number.prototype.toLocaleString = written; }
}
// which tab "this tab" is, by its name, when it has one
assert.match(one('topic.tab:' + TAB).hover, /^This tab's own rule for its topics\.\nThis tab: works\n\n/);
for (const title of [undefined, '']) assert.match(one('topic.tab:' + TAB, {}, { tab: { ...tab, title } }).hover, /^This tab's own rule for its topics\.\n\n/);

// ---- the hovers: the line's name, whole, as a narrow sidebar cuts it on the row; then what a rule of the code's lets
// in, and until when (note 613's table); the model's, as their settings
{
  // what the filter adds, by the name its own line has; not to an email a rule of his let in, which it never takes out
  const ON = `; with "${one('notForYou').name}" on, also`, NOTHING = `${ON} when it asks nothing of you.`;
  const MAIL = 'You answer or clear it, or it leaves the Inbox', PAGE = 'You comment on the page, or clear it.';
  const SAYS = {
    'teams.oneToOne': ['The other person wrote last.', `You answer or clear it${ON} once you have read it and it asks nothing of you.`],
    'teams.groupMentions': ['Someone @mentions you, or quotes a message of yours.', `You answer or clear it${NOTHING}`],
    'teams.everyMessage': ['Anyone writes.', `You read, answer or clear it${NOTHING}`],
    'teams.channelMentions': ['Someone @mentions you, or quotes a message of yours.', `You reply in its thread, post in the channel or clear it${NOTHING}`],
    'email.toYou': ['You are in To, and a person sent it: not a list, an invite or a no-reply address.', MAIL + NOTHING],
    'email.picked': ['The same sender and subject as an email you added a rule from.', `${MAIL}.`],
    'jira.mentions': ['An @mention in a comment or a description.', 'You comment, or clear it.'],
    'jira.assigned': ['Someone else assigns one to you.', 'You change the ticket, comment on it or clear it, or it goes to someone else.'],
    'jira.comments': ['Someone else comments on a ticket assigned to you.', 'You comment or clear it, or it goes to someone else.'],
    'jira.reported': ['Someone else comments on one, or it is closed by anyone but you.', 'You comment or clear it; a close goes with any change of yours too, or its reopening.'],
    'confluence.mentions': ['An @mention on a page or in a comment.', PAGE],
    'confluence.comments': ['Someone else comments on a page you created.', PAGE],
    'repos.reviews': ['A pull request asks for your review by name.', 'You review or clear it, or it is merged or closed, or no longer asks you.'],
    'repos.yours': ['One of yours has a conflict, failed CI, changes requested or a branch to update, or can be merged.',
      'There is nothing left for you to do on it, or you clear it, or hide it in the PRs tab.'],
  };
  const MORE = { 'teams.channelMentions': '\nChannels must be on in Teams as well.', 'email.picked': '\nA click lists them, to take one off.',
    'repos.reviews': '\nOne that asks a team of yours is only in Review requests.' };
  for (const l of LINES.filter((x) => x.letsIn)) {
    const [letsIn, until] = SAYS[l.id];
    assert.deepStrictEqual([l.letsIn, l.until, one(l.id).hover], [letsIn, until, `${one(l.id).name}\nLets in: ${letsIn}\nUntil: ${until}${MORE[l.id] || ''}`], l.id);
  }
  assert.deepStrictEqual(LINES.filter((x) => x.letsIn).map((l) => l.id), Object.keys(SAYS));
  // the model's five with a name: their setting's first sentence, then its "Off, …" up to a comma or the full stop
  const settings = Object.assign({}, ...[].concat(require('../package.json').contributes.configuration).map((c) => c.properties));
  for (const id of ['topic', 'todo.alerts', 'todo.offers', 'tldr', 'notForYou']) {
    const { description } = settings[writeFor(id, true).setting], [first] = description.split(/(?<=\.) /), [off] = description.match(/Off, [^,.]+/);
    assert.strictEqual(one(id).hover, `${one(id).name}\n${first}\n${off}.`, id);
  }
  // that list is gone from both sidebars (note 610), so no line, document or setting sends him to it
  for (const said of [...all().map((r) => `${r.name}\n${r.hover}`), ...LINES.filter((l) => l.letsIn && l.setting).map((l) => codeRule(codeRuleDoc(l.id))), NeedsRule.defaultRule(), ...Object.values(settings).map((s) => s.description || s.markdownDescription || '')]) {
    assert.ok(!/Not for you/.test(said), said.slice(0, 300));
  }
  // and the documents that a click on each opens give each switch its name here
  for (const [id, doc] of [['topic', Topic.defaultRule()], ['todo.alerts', TodoTime.ruleDoc()], ['todo.offers', TodoOffer.ruleDoc()], ['tldr', NeedsRule.defaultRule()], ['notForYou', NeedsRule.defaultRule()]]) {
    assert.ok(doc.includes(`"${one(id).name}" `) && doc.includes(`(${writeFor(id, true).setting})`), id);
  }
  // the offers' names the line it hangs on too
  assert.ok(TodoOffer.ruleDoc().includes(`"${one('todo.alerts').name}"`));
  // a rule in words: whose it is, and for what; its text, which is its name here, comes whole at the end
  assert.deepStrictEqual(['topic.tab:' + TAB, 'topic.company', 'words.own', 'words.company'].map((id) => one(id).hover.split('\n')[0]),
    ["This tab's own rule for its topics.", "The company's rule for each tab's topics.", 'Your own rule for Needs you.', "The company's rule for Needs you."]);
}

// ---- a page for each rule of the code's that has a switch, made from its line
const CODE = LINES.filter((l) => l.letsIn && l.setting);
assert.strictEqual(CODE.length, 13);
for (const l of CODE) {
  const at = codeRuleDoc(l.id), text = codeRule(at);
  assert.strictEqual(at, `agentic-works:/needs-you-code/${l.id}.md`);
  assert.strictEqual(text.split('\n')[0], '# ' + l.name, l.id);
  for (const part of [l.heading, l.letsIn, l.until, '`' + l.setting + '`']) assert.ok(text.includes(part), `${l.id}: ${part}`);
  assert.strictEqual(/the other way round/.test(text), !!l.flip, l.id);
}
for (const id of ['email.picked', 'topic', 'words.own', 'teams', '', undefined, 'constructor']) assert.strictEqual(codeRuleDoc(id), '', String(id));
for (const at of ['', undefined, 'agentic-works:/needs-you-code/.md', 'agentic-works:/needs-you-code/topic.md', 'agentic-works:/needs-you-code/teams.oneToOne', Topic.DEFAULT_RULE]) {
  assert.strictEqual(codeRule(at), '', String(at));
}
for (const at of ['agentic-works:/needs-you-code/email.picked.md', 'agentic-works:/needs-you-code/words.company.md', NeedsRule.DEFAULT_RULE, 'teams.oneToOne', null]) assert.strictEqual(codeRule(at), '', String(at));
{
  const OFF = ' Switched off, it puts nothing in Needs you. Nothing is marked read or cleared, and what still waits for you is back once it is on again.\n';
  assert.strictEqual(codeRule(codeRuleDoc('jira.comments')), '# Comments on your tickets\n\nNeeds you in Jira: one of the rules that code goes by, not a model.\n\n'
    + '- **Lets in:** Someone else comments on a ticket assigned to you.\n- **Until:** You comment or clear it, or it goes to someone else.\n\n'
    + 'Its switch is in the Rules tab of the AI Agents side bar, and its setting is `jira.needsYou.comments`.' + OFF);
  assert.ok(codeRule(codeRuleDoc('teams.everyMessage')).endsWith('\n\nIts switch is in the Rules tab of the AI Agents side bar. It comes switched off. '
    + 'Its setting, `teams.needsYou.mentionsOnly`, is the other way round: on there is off here.' + OFF));
  // the channels', which let nothing in while channels are off, say so; no other does
  assert.strictEqual(codeRule(codeRuleDoc('teams.channelMentions')), '# @mentions of you in channels\n\nNeeds you in Teams: one of the rules that code goes by, not a model.\n\n'
    + '- **Lets in:** Someone @mentions you, or quotes a message of yours.\n'
    + '- **Until:** You reply in its thread, post in the channel or clear it; with "What asks nothing leaves Needs you" on, also when it asks nothing of you.\n\n'
    + 'Channels must be on in Teams as well.\n\nIts switch is in the Rules tab of the AI Agents side bar, and its setting is `teams.needsYou.channelMentions`.' + OFF);
  assert.deepStrictEqual(CODE.filter((l) => /\n\nChannels must be on in Teams as well\.\n\n/.test(codeRule(codeRuleDoc(l.id)))).map((l) => l.id), ['teams.channelMentions']);
}

process.exitCode = 0;
console.log('ruleLines: ok');
