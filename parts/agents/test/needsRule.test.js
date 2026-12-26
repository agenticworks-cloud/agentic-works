'use strict';
process.exitCode = 1;
// A person's own rule for Needs you, in words (note 612): where it is kept, what is read of its file, the file made for
// one who has none, and Agentic Works' own rule as its read-only document says it.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const N = require('../src/needsRule');
const L = require('../src/itemLines');

// ---- where it is: one file a person
assert.strictEqual(N.ruleDir('/h'), '/h/.config/agentic-works/needs-you');
assert.strictEqual(N.ruleFile('/h'), '/h/.config/agentic-works/needs-you/rule.md');
assert.strictEqual(path.join(N.ruleDir('/h'), N.RULE_NAME), N.ruleFile('/h'));

// ---- what is read of the file: its lines, trimmed, without comments and blank ones; null when that is nothing
const rule = (text) => { const r = N.readRule(text); return r && r.rule; };
assert.deepStrictEqual(N.readRule('Lunch invites never do.\n'), { rule: 'Lunch invites never do.', over: false });
assert.strictEqual(rule('File shares from Kim matter to me.\n\n  - Lunch invites never do. \n'), 'File shares from Kim matter to me.\n- Lunch invites never do.');
assert.strictEqual(rule('One.\r\nTwo.\rThree.'), 'One.\nTwo.\nThree.', "any line's end");
assert.strictEqual(rule('\ufeffOne.\u0007\u0000\tTwo.'), 'One.\tTwo.', 'no control character but a tab, nor an editor\'s mark at its start');
assert.strictEqual(rule('<!-- how to\nwrite one -->\nOne.\n<!-- x -->Two.<!-- y --> Three.'), 'One.\nTwo. Three.', 'each comment, over lines too, and not what is between two');
assert.strictEqual(rule('One.\n<!-- not closed\nTwo.'), 'One.\n<!-- not closed\nTwo.', 'a comment with no end hides nothing');
for (const none of ['', ' \n\t\n', '<!-- only a comment -->\n', null, undefined]) assert.strictEqual(N.readRule(none), null, JSON.stringify(none));

// its first 1,000 characters, as whole lines, so no line is read in half; none, when the first one is longer than that
{
  const line = (c, n) => c.repeat(n);
  const whole = N.readRule([line('a', 600), line('b', 399)].join('\n'));
  assert.deepStrictEqual([whole.rule.length, whole.over], [1000, false]);
  const over = N.readRule([line('a', 600), line('b', 400), 'c'].join('\n'));
  assert.deepStrictEqual(over, { rule: line('a', 600), over: true }, 'nothing after the line that does not fit, though it would');
  assert.deepStrictEqual(N.readRule(line('a', 1001)), { rule: '', over: true });
  assert.deepStrictEqual(N.readRule(line('a', 1001) + '\nLunch invites never do.'), { rule: '', over: true }, 'nor any after it');
  assert.deepStrictEqual(N.readRule(line('a', 1000)), { rule: line('a', 1000), over: false });
  assert.deepStrictEqual(N.readRule(line('a', 1000) + '\n<!-- ' + line('b', 500) + ' -->\n\n'), { rule: line('a', 1000), over: false }, 'a comment and blank lines are no part of it');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'needs-rule-'));
try {
  // ---- as it is now: none, what the file says, or why it can't be read; and what counts of it, '' for nothing
  assert.deepStrictEqual([N.ownRule(tmp), N.ruleInUse(tmp)], [null, ''], 'no file: none');
  fs.mkdirSync(N.ruleFile(tmp), { recursive: true });
  const { error, ...rest } = N.ownRule(tmp);
  assert.deepStrictEqual(rest, {}); assert.match(error, /^EISDIR/); assert.strictEqual(N.ruleInUse(tmp), '');
  fs.rmdirSync(N.ruleFile(tmp));
  fs.writeFileSync(N.ruleFile(tmp), 'Lunch invites never do.\n');
  assert.deepStrictEqual(N.ownRule(tmp), { rule: 'Lunch invites never do.', over: false });
  assert.strictEqual(N.ruleInUse(tmp), 'Lunch invites never do.');

  // ---- the file a click makes for one who has none: a comment that says how, which is no rule; one there is left
  // alone. Its examples stand on their own, as a line must once the one above it goes
  const at = path.join(tmp, 'new');
  assert.strictEqual(N.makeFile(at), N.ruleFile(at));
  const made = fs.readFileSync(N.ruleFile(at), 'utf8');
  assert.strictEqual(made, `<!--
What matters to you in Teams and Email, in your own words, one rule a line. For example:

  File shares from Kim matter to me.
  Lunch invites never matter to me.

A small model goes by them when it sorts Needs you: what you say matters stays up, what you say doesn't goes to
Not for you. They go for messages from now on. Up to 1,000 characters; a comment like this one isn't read.
-->
`);
  assert.strictEqual(N.ownRule(at), null, 'no rule yet');
  if (process.platform !== 'win32') assert.deepStrictEqual([N.ruleDir(at), N.ruleFile(at)].map((p) => (fs.statSync(p).mode & 0o777).toString(8)), ['700', '600'], 'his alone');
  fs.appendFileSync(N.ruleFile(at), 'Lunch invites never do.\n');
  assert.strictEqual(N.ownRule(at).rule, 'Lunch invites never do.', 'what is written under it is');
  N.makeFile(at);
  assert.strictEqual(fs.readFileSync(N.ruleFile(at), 'utf8'), made + 'Lunch invites never do.\n', 'left as it is');
  fs.writeFileSync(path.join(tmp, 'file'), '');
  assert.throws(() => N.makeFile(path.join(tmp, 'file')), /ENOTDIR|EEXIST/, 'one that cannot be made says why');
  const write0 = fs.writeFileSync;
  fs.writeFileSync = () => { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
  try { assert.throws(() => N.makeFile(path.join(tmp, 'full')), /^Error: ENOSPC/, 'nor one that cannot be written'); }
  finally { fs.writeFileSync = write0; }

  // ---- what a click on his row opens: the file, made first; while it holds no rule, at its last line, where one goes
  const click = path.join(tmp, 'click'), its = N.ruleFile(click);
  assert.strictEqual(N.toOpen(click), its + '#L10');
  assert.deepStrictEqual([fs.readFileSync(its, 'utf8'), made.split('\n').length, made.split('\n')[9]], [made, 10, '']);
  assert.strictEqual(N.toOpen(click), its + '#L10', 'closed with nothing written, and clicked again');
  fs.appendFileSync(its, 'Lunch invites never do.\n');
  assert.strictEqual(N.toOpen(click), its, 'with a rule: as any file');
  assert.strictEqual(fs.readFileSync(its, 'utf8'), made + 'Lunch invites never do.\n', 'left as it is');
  fs.writeFileSync(its, 'x'.repeat(1001));
  assert.strictEqual(N.toOpen(click), its, 'nor to its last line when none of it is used: it is there to be read');
  assert.throws(() => N.toOpen(path.join(tmp, 'file')), /ENOTDIR|EEXIST/);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// ---- what a tab says when it isn't, as its work ends, what it was as that began: the lines that came, and those that went
{
  const SAYS = 'Your rule for Needs you changed while this tab worked.', ANA = 'Mail from Ana matters to me.';
  const KIM = 'File shares from Kim matter to me.', LUNCH = 'Lunch invites never matter to me.', ALL = 'All-hands mail is an announcement.';
  assert.strictEqual(N.changeNote('', LUNCH), `${SAYS} New: "${LUNCH}"`);
  assert.strictEqual(N.changeNote(LUNCH, ''), `${SAYS} Gone: "${LUNCH}"`);
  assert.strictEqual(N.changeNote([KIM, LUNCH, ANA].join('\n'), [LUNCH, ALL, 'Lunch.'].join('\n')), `${SAYS} New: "${ALL}" "Lunch." Gone: "${KIM}" "${ANA}"`, 'not the one that stays');
  for (const [was, now] of [['', ''], [LUNCH, LUNCH], [`${KIM}\n${LUNCH}`, `${LUNCH}\n${KIM}`]]) assert.strictEqual(N.changeNote(was, now), '', 'the same lines, in whatever order');
}

// ---- Agentic Works' own, as its read-only document says it (the Rules tab): what the run is asked, as the code asks it,
// with both rules in their places
assert.strictEqual(N.DEFAULT_RULE, 'agentic-works:/needs-you-rule.md');
{
  const when = new Date(2026, 0, 2, 3, 4).toISOString();
  const ask = (rules) => L.prompt({ name: "<the chat's name>", me: '<your name>', unit: 'message', kind: 'oneOnOne',
    last: { time: when, text: '<your own last message, if theirs came after one>' },
    messages: [{ from: '<who wrote it>', time: when, text: '<an earlier message>' }, { from: '<who wrote it>', time: when, text: '<the message that put it in Needs you>', reason: true }] },
  '…', { judge: true, rules });
  const asked = ask({ company: "<the company's rule>", own: '<your own rule>' });
  assert.ok(asked.includes('→ [2026-01-02 03:04] <who wrote it>:') && asked.includes('← [2026-01-02 03:04] <your name>:'), asked);
  const text = N.defaultRule(), lines = text.split('\n');
  const shown = lines.filter((l) => l.startsWith('    ')).map((l) => l.slice(4)).join('\n');
  assert.strictEqual(shown, asked.split('2026-01-02 03:04').join('<when>'));
  assert.ok(text.startsWith("# Agentic Works' rule for Needs you\n\n") && text.endsWith('\n') && !text.endsWith('\n\n'));
  for (const say of ['agents.needsYouTldr.enabled', 'agents.needsYouFilter.enabled', 'needsYou in its company file', 'Only a sure no']) assert.ok(text.includes(say), say);
  // what it says isn't asked with neither rule: with that taken out, it is what such a run is asked
  const from = asked.indexOf('Go by these rules too'), to = asked.indexOf('The name and the messages'), end = asked.indexOf('\n', to);
  assert.ok(text.includes('(with neither, the lines from "Go by these rules too" up to "The name and the messages" aren\'t there, nor is that line\'s last sentence):\n\n'));
  assert.strictEqual(asked.slice(0, from) + asked.slice(to, asked.lastIndexOf('. ', end) + 1) + asked.slice(end), ask(null));
}

// ---- the switches: the two settings, each opened from the Rules tab by its target
assert.deepStrictEqual([N.TLDR_SETTING, N.FILTER_SETTING], ['agents.needsYouTldr.enabled', 'agents.needsYouFilter.enabled']);
assert.strictEqual(N.settingOf('setting:agents.needsYouTldr.enabled'), 'agents.needsYouTldr.enabled');
assert.strictEqual(N.settingOf('setting:agents.needsYouFilter.enabled'), 'agents.needsYouFilter.enabled');
for (const other of ['setting:agents.topic.enabled', 'setting:', 'agents.needsYouTldr.enabled', '/x', '', undefined]) assert.strictEqual(N.settingOf(other), '', String(other));

process.exitCode = 0;
console.log('needsRule: ok');
