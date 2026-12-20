'use strict';
// A tab's topic: which messages are worth asking about, what Haiku is asked, and what of its answer is kept.
const assert = require('assert');
const Topic = require('../src/topic');

// ---- short messages are answers and nudges, not new subjects: no call
for (const m of ['yes', 'sub-agent', 'choose B', 'merged', 'write handoff note, copiable', '', '   ', 'one two three four five'])
  assert.strictEqual(Topic.worthAsking(m), false, JSON.stringify(m));
for (const m of ['one two three four five six', 'please look at why the secret check fires on tool output', '  a\nb\tc  d e f '])
  assert.strictEqual(Topic.worthAsking(m), true, JSON.stringify(m));
assert.strictEqual(Topic.words('write handoff note, copiable'), 4);
assert.strictEqual(Topic.words(' a\n\nb\tc '), 3);
// ---- once the agent has answered, a short message is a reply ("ok", "do B"): what it is about is in the answer before
// it, so it is asked about with that answer (Sean, 2026-12-06: works8's topic stayed "worker session setup" after his
// "ok" to its suggestion for the busy icon: "a prompt response had the clue"). With no answer before it (a tab's first
// message), or as a slash command (/compact), it asks nothing, as before
const ANSWER = 'In one line: keep the tab icon busy while only its sub-agents work.';
for (const m of ['ok', 'yes', 'choose B', 'write handoff note, copiable', 'one two three four five'])
  assert.strictEqual(Topic.worthAsking(m, ANSWER), true, JSON.stringify(m));
for (const a of ['', '  \n', undefined, null]) assert.strictEqual(Topic.worthAsking('ok', a), false, 'no answer before it: ' + JSON.stringify(a));
for (const m of ['', '   ', '/compact', '/model opus', ' /clear ']) assert.strictEqual(Topic.worthAsking(m, ANSWER), false, JSON.stringify(m));
assert.strictEqual(Topic.worthAsking('/review the secret check code paths please', ANSWER), true, 'a long one, as before');
assert.deepStrictEqual(['ok', 'one two three four five', 'one two three four five six', '/compact', '', '  '].map((m) => Topic.isReply(m)), [true, true, false, false, false, false]);

// ---- the prompt: the current topic, or none, and the message cut to its first 1,500 characters
{
  const p = Topic.prompt('', 'why does the secret check fire on tool output here');
  assert(p.includes('Current topic: none\n'), p);
  assert(p.includes('<message>\nwhy does the secret check fire on tool output here\n</message>'), p);
  assert(/reply exactly SAME/.test(p) && /2 to 4 words, lower case, no trailing punctuation/.test(p), p);
  const q = Topic.prompt('secret check', 'x'.repeat(1499) + 'yz' + 'w'.repeat(3000));
  assert(q.includes('Current topic: secret check\n'));
  assert(q.includes('x'.repeat(1499) + 'y\n</message>'), 'cut at 1,500 characters');
  assert(!q.includes('yz'));
}

// ---- a reply's question: the agent's last answer before the message, its first 1,000 and last 500 characters when it
// is longer than 1,500 (the end is where an answer asks what the reply answers); a longer message is asked as before
{
  const p = Topic.prompt('worker session setup', 'ok', undefined, ANSWER);
  assert.strictEqual(p, 'You keep a short topic for a chat between a user and a coding agent.\n'
    + 'Current topic: worker session setup\n'
    + "The agent's last answer, which the user's new message replies to:\n"
    + `<answer>\n${ANSWER}\n</answer>\n`
    + "The user's new message:\n"
    + '<message>\nok\n</message>\n'
    + 'If the message, read with the answer it replies to, continues the current topic, reply exactly SAME. Otherwise reply with a new topic of 2 to 4 words, '
    + 'lower case, no trailing punctuation. Reply with nothing else.');
  const L = 'please find out why the secret check fires on tool output';
  assert.strictEqual(Topic.prompt('secret check', L, undefined, ANSWER), Topic.prompt('secret check', L), 'a long message: as before, without the answer');
  assert.strictEqual(Topic.prompt('', 'ok', undefined, '  '), Topic.prompt('', 'ok'), 'no answer: none in the question');
  const long = 'a'.repeat(999) + 'bc' + 'd'.repeat(3000) + 'ef' + 'g'.repeat(499);
  const q = Topic.prompt('', 'yes', undefined, long);
  assert(q.includes('<answer>\n' + 'a'.repeat(999) + 'b\n…\n' + 'f' + 'g'.repeat(499) + '\n</answer>\n'), 'its first 1,000 and last 500 characters');
  assert(!q.includes('bc') && !q.includes('dd') && !q.includes('ef'));
  const fits = 'x'.repeat(1500);
  assert(Topic.prompt('', 'yes', undefined, fits).includes('<answer>\n' + fits + '\n</answer>\n'), '1,500 characters: whole');
  // the rules go after it, as after a long message's
  const rules = { tab: { rule: 'Name the session a handoff came from.', words: 6 } };
  assert.strictEqual(Topic.prompt('x', 'ok', rules, ANSWER), Topic.prompt('x', 'ok', undefined, ANSWER).replace('2 to 4 words', '2 to 6 words') + '\n'
    + "This chat's rule for topics: Name the session a handoff came from.\n"
    + 'Where a rule disagrees with what comes before it, the later one wins. Either way, reply with SAME or the topic alone.');
}

// ---- an answer as the output channel says it: on one line, its first 120 characters
assert.strictEqual(Topic.gist('  The user is asking\nabout   the budget  '), 'The user is asking about the budget');
assert.strictEqual(Topic.gist('w'.repeat(120)), 'w'.repeat(120));
assert.strictEqual(Topic.gist('w'.repeat(121)), 'w'.repeat(120) + '…');
for (const a of ['', '  \n', undefined, null]) assert.strictEqual(Topic.gist(a), '', JSON.stringify(a));

// ---- the answer
const same = { same: true };
for (const a of ['SAME', 'same', 'Same.', ' "SAME" ', '**SAME**', 'SAME\n', "'same'!"]) assert.deepStrictEqual(Topic.parse(a), same, JSON.stringify(a));
assert.deepStrictEqual(Topic.parse('secret check in tool output'), { topic: 'secret check in tool output' });
assert.deepStrictEqual(Topic.parse('  "Release notes draft."  \n'), { topic: 'Release notes draft' }, 'trimmed, unquoted, trailing punctuation gone');
assert.deepStrictEqual(Topic.parse('`acme   login\n flow`'), { topic: 'acme login flow' }, 'whitespace collapsed');
assert.deepStrictEqual(Topic.parse('panel'), { topic: 'panel' }, 'one word is kept');
assert.deepStrictEqual(Topic.parse('one two three four five six'), { topic: 'one two three four five six' }, 'six words are kept');
// a label before it is not the topic (Sean, 2026-12-02: the working line showed "new topic:", as Haiku had answered,
// echoing the prompt's "reply with a new topic")
for (const [a, want] of [['new topic: tab icons', 'tab icons'], ['New topic: Tab icons', 'Tab icons'], ['**New topic:** tab icons', 'tab icons'],
  ['**New topic**: tab icons', 'tab icons'], ['Topic: release notes', 'release notes'], ['"New Topic: acme login flow."', 'acme login flow']])
  assert.deepStrictEqual(Topic.parse(a), { topic: want }, JSON.stringify(a));
for (const a of ['new topic:', 'Topic:', '**New topic:**']) assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));
assert.deepStrictEqual(Topic.parse('topic naming'), { topic: 'topic naming' }, 'a topic of its own that starts with the word');
// an answer that explains itself first, its topic or SAME on a line of its own at the end, as Haiku answered once in
// three when asked about Sean's message of 2026-12-02 (his "the topic is not merge, it's remove new topic:": thrown
// away, the answer left the topic before it showing): the last line
assert.deepStrictEqual(Topic.parse('The message is about the spinner above the composer, a different subject, so a new topic fits.\n\ncomposer spinner icons'), { topic: 'composer spinner icons' });
assert.deepStrictEqual(Topic.parse('It goes on with the current topic.\nSAME'), same);
assert.deepStrictEqual(Topic.parse('New topic:\n**composer spinner icons**'), { topic: 'composer spinner icons' }, 'a label on a line of its own');
assert.strictEqual(Topic.parse('The user is asking about the budget reader\nand wants a closer look at it later today'), null, 'a sentence over two lines is still no topic');
// a short line before it, which joined to it would pass for a topic: the last line still, set apart by a blank line or
// a line that ends as a sentence does (a topic broken over two lines, as above, is one topic)
assert.deepStrictEqual(Topic.parse('Sure.\nSAME'), same);
assert.deepStrictEqual(Topic.parse('Still on it.\nrelease notes draft'), { topic: 'release notes draft' });
assert.deepStrictEqual(Topic.parse('A new subject\n\nrelease notes draft'), { topic: 'release notes draft' });
assert.deepStrictEqual(Topic.parse('SAME\n\nThe message goes on with the current topic, so it stays as it is.'), null, 'its last line no answer: none (the topic stays)');
// a label before SAME is SAME, never a topic "SAME"
for (const a of ['Topic: SAME', 'New topic: same', '**New topic:** SAME', 'New topic:\nSAME']) assert.deepStrictEqual(Topic.parse(a), same, JSON.stringify(a));
// a dash for the colon is a label too, a dash in a word is not; the label's words alone are no topic
assert.deepStrictEqual(Topic.parse('New Topic - tab icons'), { topic: 'tab icons' });
assert.deepStrictEqual(Topic.parse('New topic — tab icons'), { topic: 'tab icons' });
assert.deepStrictEqual(Topic.parse('topic-modeling basics'), { topic: 'topic-modeling basics' });
for (const a of ['new topic', 'New Topic.', 'topic']) assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));
// one kept with its label before: shown without it
assert.strictEqual(Topic.unlabel('new topic: tab icons'), 'tab icons');
assert.strictEqual(Topic.unlabel('tab icons'), 'tab icons');
assert.strictEqual(Topic.unlabel(''), '');
// "New:" alone is a label too (Sean, 2026-12-19: the working line showed "NEW:" before the topic, as Haiku had
// answered, setting NEW against the prompt's SAME; asked again with "Current topic: NEW: …", it answered so again)
for (const [a, want] of [['NEW: release notes draft', 'release notes draft'], ['New: tab icons', 'tab icons'],
  ['**NEW:** tab icons', 'tab icons'], ['New - tab icons', 'tab icons'], ['"NEW: acme login flow."', 'acme login flow']])
  assert.deepStrictEqual(Topic.parse(a), { topic: want }, JSON.stringify(a));
assert.deepStrictEqual(Topic.parse('NEW: SAME'), same, 'a label before SAME is SAME');
for (const a of ['NEW:', '**New:**', 'NEW', 'New.']) assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));
// the word starting a topic, with no colon or spaced dash after it, is the topic's own; and the word is "new" alone, not
// one that starts with it ("news:")
for (const a of ['new login page', 'news feed layout', 'new-user flow', 'news: feed layout', 'newsletter - signup form'])
  assert.deepStrictEqual(Topic.parse(a), { topic: a }, a);
// one kept with it before, as that tab's was: shown, and asked about, without it
assert.strictEqual(Topic.unlabel('NEW: release notes draft'), 'release notes draft');
assert.strictEqual(Topic.unlabel('new login page'), 'new login page');
// a topic kept with a tab, as it comes back: one that is no topic, as an earlier version kept from an answer of the label
// alone ("NEW") or with SAME behind it ("NEW: SAME"), comes back as none; any other as it was kept, its label taken off
for (const t of ['NEW', 'New', 'New topic', 'NEW: SAME', 'Topic: same', '**New**', 'New.', '', undefined]) assert.strictEqual(Topic.kept(t), '', String(t));
for (const [t, want] of [['NEW: release notes draft', 'release notes draft'], ['new login page', 'new login page'],
  ['Same day delivery', 'Same day delivery'], ['release notes draft!', 'release notes draft!']])
  assert.strictEqual(Topic.kept(t), want, t);
// the label alone is what an answer's reading takes for it, its marks off: a topic with the word and letters other than
// a to z is a topic, kept as it is
for (const t of ['new 로그인 페이지', '로그인 페이지 new', 'topic 🎯']) assert.strictEqual(Topic.kept(t), t, t);
for (const a of ['', '  ', '...', '""', 'one two three four five six seven', 'a'.repeat(41), 'The message is about something else entirely and so here is a long topic', undefined, null])
  assert.strictEqual(Topic.parse(a), null, JSON.stringify(a));
// a reply parroted back as the topic (Sean, 2026-12-10: the working line showed "yes" after he approved a design;
// Haiku, asked with the answer before it, echoed his reply instead of SAME). On a reply turn the reply text is passed,
// and a topic that is just the reply — however labelled, cased or punctuated — is thrown away, so the topic stays.
assert.strictEqual(Topic.parse('yes', 4, 'yes'), null, 'the reply echoed back: not taken');
assert.strictEqual(Topic.parse('New topic: yes', 4, 'yes'), null, 'the reply echoed back under a label');
assert.strictEqual(Topic.parse('"Yes."', 4, 'yes'), null, 'the reply echoed back, quoted and capitalised');
assert.strictEqual(Topic.parse('do b', 4, 'do B'), null, 'a two-word reply echoed back');
assert.deepStrictEqual(Topic.parse('composer spinner icons', 4, 'yes'), { topic: 'composer spinner icons' }, 'a real new topic on a reply turn is kept');
assert.deepStrictEqual(Topic.parse('yes', 4), { topic: 'yes' }, 'no reply text: the parser is unchanged, one word still kept');
assert.deepStrictEqual(Topic.parse('SAME', 4, 'yes'), same, 'SAME on a reply turn still keeps the topic');

// ---- rules for the topic: the company's, then the tab's own, after Agentic Works' words, the later winning; the word
// limit the tab's, else the company's, else 4. Without one, the question is as it was
{
  const M = 'here is the handoff from works4 about the topic rules list';
  const ask = (words) => 'You keep a short topic for a chat between a user and a coding agent.\n'
    + 'Current topic: works4 handoff\n'
    + "The user's new message:\n"
    + `<message>\n${M}\n</message>\n`
    + `If the message continues the current topic, reply exactly SAME. Otherwise reply with a new topic of 2 to ${words} words, `
    + 'lower case, no trailing punctuation. Reply with nothing else.';
  const LAST = 'Where a rule disagrees with what comes before it, the later one wins. Either way, reply with SAME or the topic alone.';
  for (const rules of [undefined, {}, { company: null, tab: null }, { company: { rule: '', words: 0 }, tab: { rule: '', words: 0 } }])
    assert.strictEqual(Topic.prompt('works4 handoff', M, rules), ask(4), 'no rule: as before ' + JSON.stringify(rules));
  const company = { rule: 'Start with the Jira key when the message has one.', words: 6 };
  const tab = { rule: "If it's a handoff note, name the session it came from, like works4.", words: 8 };
  assert.strictEqual(Topic.prompt('works4 handoff', M, { company, tab }), ask(8) + '\n'
    + "The company's rule for topics: Start with the Jira key when the message has one.\n"
    + "This chat's rule for topics: If it's a handoff note, name the session it came from, like works4.\n" + LAST);
  assert.strictEqual(Topic.prompt('works4 handoff', M, { company, tab: { rule: tab.rule, words: 0 } }), ask(6) + '\n'
    + "The company's rule for topics: Start with the Jira key when the message has one.\n"
    + "This chat's rule for topics: If it's a handoff note, name the session it came from, like works4.\n" + LAST, "the company's limit when the tab sets none");
  assert.strictEqual(Topic.prompt('works4 handoff', M, { tab: { rule: '', words: 10 } }), ask(10), 'a limit alone: no rule lines');
  assert.strictEqual(Topic.prompt('works4 handoff', M, { tab: { rule: tab.rule, words: 0 } }), ask(4) + '\n'
    + "This chat's rule for topics: If it's a handoff note, name the session it came from, like works4.\n" + LAST);
  assert.deepStrictEqual([Topic.limit({ company, tab }), Topic.limit({ company }), Topic.limit({ tab: { rule: 'x', words: 0 } }), Topic.limit()], [8, 6, 4, 4]);
}
// a longer limit lets a longer answer through, two words over it as before; 40 characters, and 10 more a word past 4
assert.deepStrictEqual(Topic.parse('one two three four five six seven eight nine ten', 8), { topic: 'one two three four five six seven eight nine ten' });
assert.strictEqual(Topic.parse('one two three four five six seven eight nine ten eleven', 8), null);
assert.strictEqual(Topic.parse('one two three four five six seven'), null, 'the default still stops at six');
assert.deepStrictEqual(Topic.parse('a'.repeat(80), 8), { topic: 'a'.repeat(80) });
assert.strictEqual(Topic.parse('a'.repeat(81), 8), null);
assert.strictEqual(Topic.parse('a'.repeat(41), 4), null);

// ---- a tab's rule file, as its agent writes it (skills/agentic-works-topic): the rule, and words in front matter
assert.deepStrictEqual(Topic.readRule("---\nwords: 8\n---\nIf it's a handoff note, name the session.\n"), { rule: "If it's a handoff note, name the session.", words: 8 });
assert.deepStrictEqual(Topic.readRule('Name it after the ticket.'), { rule: 'Name it after the ticket.', words: 0 }, 'no front matter: the whole file is the rule');
assert.deepStrictEqual(Topic.readRule('---\r\nwords: 6\r\n---\r\nA rule.\r\n'), { rule: 'A rule.', words: 6 });
assert.deepStrictEqual(Topic.readRule('---\nwords: 12\n---\n'), { rule: '', words: 12 }, 'a limit alone');
for (const w of ['1', '13', 'eight', '8.5', '-3', ''])
  assert.deepStrictEqual(Topic.readRule(`---\nwords: ${w}\n---\nA rule.`), { rule: 'A rule.', words: 0 }, 'a limit not from 2 to 12 is left out: ' + w);
for (const t of ['', '  \n', null, undefined, '---\n---\n', '---\nwords: 30\n---\n  '])
  assert.strictEqual(Topic.readRule(t), null, JSON.stringify(t));
assert.strictEqual(Topic.readRule('r'.repeat(499) + 'st' + 'u'.repeat(100)).rule, 'r'.repeat(499) + 's', 'its first 500 characters');
// where it is: one file a tab, by its id, in Agentic Works' own folder; an id that isn't one names none
assert.strictEqual(Topic.ruleFile('tab-t', '/h'), '/h/.config/agentic-works/topic-rules/tab-t.md');
for (const id of ['', '../x', 'a/b', undefined, null]) assert.strictEqual(Topic.ruleFile(id, '/h'), '', JSON.stringify(id));
assert.strictEqual(Topic.ruleDir('/h'), '/h/.config/agentic-works/topic-rules', 'the folder they are in');
// Agentic Works' own rule, as its read-only document says it (the Rules tab), the question as the code asks it
assert.strictEqual(Topic.DEFAULT_RULE, 'agentic-works:/topic-rule.md');
assert.strictEqual(Topic.defaultRule(), "# Agentic Works' topic rule\n\n"
  + "A tab's topic, the few words on its working line, is asked of a small model at each message of 6 words or more, with this question:\n\n"
  + '    You keep a short topic for a chat between a user and a coding agent.\n'
  + "    Current topic: <the tab's topic>\n"
  + "    The user's new message:\n"
  + '    <message>\n'
  + "    <the user's message>\n"
  + '    </message>\n'
  + '    If the message continues the current topic, reply exactly SAME. Otherwise reply with a new topic of 2 to 4 words, lower case, no trailing punctuation. Reply with nothing else.\n\n'
  + 'A shorter message, once the agent has answered, is a reply ("ok", "do B"). It is asked about with the agent\'s last answer before it, its first 1,000 and last 500 characters when it is longer; a slash command is not asked about:\n\n'
  + '    You keep a short topic for a chat between a user and a coding agent.\n'
  + "    Current topic: <the tab's topic>\n"
  + "    The agent's last answer, which the user's new message replies to:\n"
  + '    <answer>\n'
  + "    <the agent's last answer>\n"
  + '    </answer>\n'
  + "    The user's new message:\n"
  + '    <message>\n'
  + "    <the user's reply>\n"
  + '    </message>\n'
  + '    If the message, read with the answer it replies to, continues the current topic, reply exactly SAME. Otherwise reply with a new topic of 2 to 4 words, lower case, no trailing punctuation. Reply with nothing else.\n\n'
  + "The company's rule (topic in its company file) and the tab's own (tell the tab how to pick its topics) are added after either question, the tab's last; where they disagree, the later one wins. "
  + 'Either may let a topic have up to 12 words.\n');
// which tab a file there is: its name without .md; any other file is none
assert.deepStrictEqual(['tab-t.md', 'tab-t.md.tmp', '.tab-t.md', 'a b.md', 'notes.txt'].map(Topic.ruleId), ['tab-t', '', '', '', '']);

// ---- a Codex tab's small model: the first fast, cheap one its catalog lists (newest first), else none
const cat = (...slugs) => ({ defaultModel: { label: '', slug: '' }, models: slugs.map((v) => ({ value: v, label: v.toUpperCase(), efforts: ['low', 'medium'] })) });
assert.strictEqual(Topic.smallModel(cat('gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.6-luna')), 'gpt-6-luna', 'the newest of the small ones');
assert.strictEqual(Topic.smallModel(cat('gpt-7', 'gpt-7-mini', 'gpt-7-nano')), 'gpt-7-mini');
assert.strictEqual(Topic.smallModel(cat('gpt-6.2-sol', 'gpt-6.2-astra')), '', 'none offered');
assert.strictEqual(Topic.smallModel(cat('lunatic-1')), '', 'a word, not a part of one');
assert.strictEqual(Topic.smallModel(null), '');

// ---- a Claude tab's profile without Haiku: the line in a failed run's output where Claude Code (in print mode, as of
// 2.1.119) says the backend won't serve the model it asked for, or a LiteLLM gateway does; '' for any other failure
const NO_HAIKU = [
  // a 404, from the API or a gateway
  "There's an issue with the selected model (claude-haiku-4-5). It may not exist or you may not have access to it. Run --model to pick a different model.",
  'The model claude-haiku-4-5 is not available on your Bedrock deployment. Try --model to switch to claude-sonnet-4-6, or ask your admin to enable this model.',
  // Bedrock, about the model id
  "API Error (us.anthropic.claude-haiku-4-5-v1:0): You don't have access to the model with the specified model ID.. Run --model to pick a different model.",
  // a LiteLLM gateway: a name it doesn't route, and a model the key may not use
  'API Error: 400 {"error":{"message":"litellm.BadRequestError: Invalid model name passed in model=claude-haiku-4-5. Call `/v1/models` to view available models for your key.","type":"invalid_request_error"}}',
  'Failed to authenticate. API Error: 401 {"error":{"message":"Authentication Error, key not allowed to access model. This key can only access models=[\'acme-opus\']. Tried to access claude-haiku-4-5","type":"auth_error"}}',
];
for (const line of NO_HAIKU) assert.strictEqual(Topic.modelMissing(line + '\n'), line, line);
assert.strictEqual(Topic.modelMissing('Permission allow rule (../.claude/settings.json): Bash(grep x) has a wildcard\n  ' + NO_HAIKU[0] + '  \nbye\n'), NO_HAIKU[0], 'the line that says so, among others');
for (const other of ['API Error: Repeated 529 Overloaded errors. The API is at capacity', 'Error: overloaded', 'Request timed out',
  'Failed to authenticate. API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
  'Credit balance is too low', 'Invalid API key · Please run /login', '', null]) assert.strictEqual(Topic.modelMissing(other), '', String(other));
assert.strictEqual(Topic.modelMissing('x'.repeat(400) + ' Invalid model name passed in model=haiku').length, 300, 'cut for the output channel');

// ---- a topic the user types, in its box where the topic shows or in VS Code's from the tab's menu: as typed, its spaces
// made single, on one line, up to 80 characters; nothing, or only spaces, clears it. The page runs the same function
assert.strictEqual(Topic.TYPED, 80);
assert.strictEqual(Topic.typed('  Handoff notes \t for\nworks2 '), 'Handoff notes for works2');
for (const none of ['', '   ', '\n\t', undefined, null]) assert.strictEqual(Topic.typed(none), '', JSON.stringify(none));
assert.strictEqual(Topic.typed('x'.repeat(81)), 'x'.repeat(80), 'cut to 80');
assert.strictEqual(Topic.typed('x'.repeat(79) + ' yz'), 'x'.repeat(79), 'and no space left at the end of it');
// longer, as a topic Haiku named under a rule of many words may be: cut after its last whole word within the 80
const LONG_TOPIC = 'release notes for the panel changes and the login redirect fix and the budget reader';
assert.strictEqual(Topic.typed(LONG_TOPIC), 'release notes for the panel changes and the login redirect fix and the budget');
assert.strictEqual(Topic.typed('x'.repeat(80) + ' more'), 'x'.repeat(80), 'a word of 80 and the next');

console.log('TOPIC OK');
