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

A small model goes by them when it sorts Needs you: what you say matters stays, what you say doesn't leaves. They go
for messages from now on. Up to 1,000 characters; a comment like this one isn't read.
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
  const w = (rule, off = false) => ({ rule, off });
  assert.strictEqual(N.changeNote(w(''), w(LUNCH)), `${SAYS} New: "${LUNCH}"`);
  assert.strictEqual(N.changeNote(w(LUNCH), w('')), `${SAYS} Gone: "${LUNCH}"`);
  assert.strictEqual(N.changeNote(w([KIM, LUNCH, ANA].join('\n')), w([LUNCH, ALL, 'Lunch.'].join('\n'))), `${SAYS} New: "${ALL}" "Lunch." Gone: "${KIM}" "${ANA}"`, 'not the one that stays');
  for (const [was, now] of [['', ''], [LUNCH, LUNCH], [`${KIM}\n${LUNCH}`, `${LUNCH}\n${KIM}`]]) {
    for (const off of [false, true]) assert.strictEqual(N.changeNote(w(was, off && !!was), w(now, off && !!now)), '', 'the same lines, in whatever order');
  }
  // switched off or on as it worked, with the same lines or others
  const A = 'Kim matters.', B = 'Lunch never.', HEAD = 'Your rule for Needs you ';
  assert.deepStrictEqual([
    N.changeNote(w(A), w(A)), N.changeNote(w(A), w(A, true)), N.changeNote(w(A, true), w(A)),
    N.changeNote(w(A), w(A + '\n' + B)), N.changeNote(w(A, true), w(A + '\n' + B)), N.changeNote(w(A, true), w(B, true)),
    N.changeNote(w(''), w(A, true)), N.changeNote(w(A, true), w('')), N.changeNote(w(A), w(B, true)),
    N.changeNote(w(A + '\n' + B), w(B + '\n' + A, true)),
  ], [
    '', HEAD + 'was switched off while this tab worked.', HEAD + 'was switched on while this tab worked.',
    HEAD + `changed while this tab worked. New: "${B}"`, HEAD + `changed while this tab worked. New: "${B}" It was switched on too.`,
    HEAD + `changed while this tab worked. New: "${B}" Gone: "${A}" It is switched off.`,
    HEAD + `changed while this tab worked. New: "${A}" It is switched off.`, HEAD + `changed while this tab worked. Gone: "${A}"`,
    HEAD + `changed while this tab worked. New: "${B}" Gone: "${A}" It was switched off too.`,
    HEAD + 'was switched off while this tab worked.',
  ]);
}

// ---- the mark that switches his rule off (note 613), as files are really written
{
  const TEXT = 'File shares from Kim matter to me.\nLunch invites never matter to me.\n';
  const RULE = TEXT.trim(), isOff = (t) => !!(N.readRule(t) || {}).off;
  for (const t of ['<!-- off -->\n' + TEXT, '<!--OFF-->\n' + TEXT, '\n\n  <!--  Off --> \n' + TEXT, '\ufeff<!-- off -->\n' + TEXT,
    ('<!-- off -->\n' + TEXT).replace(/\n/g, '\r\n'), '<!-- What matters to you.\n\nSay it here. -->\n<!-- off -->\n' + TEXT]) {
    assert.deepStrictEqual(N.readRule(t), { rule: RULE, over: false, off: true }, JSON.stringify(t));
    assert.deepStrictEqual(N.readRule(N.setOff(t, false)), { rule: RULE, over: false }, 'and on again');
    assert.strictEqual(N.setOff(t, true), t, 'off already: nothing changes');
  }
  // no mark: on the rule's own line, after a rule, inside a longer comment, a comment that isn't closed, another
  // comment or words on its line, or its word on a line of its own
  for (const t of ['<!-- off --> ' + TEXT, TEXT + '<!-- off -->\n', '<!-- off for now -->\n' + TEXT, '<!-- off\n' + TEXT,
    '<!-- why --> <!-- off -->\n' + TEXT, '<!-- off --> <!-- why -->\n' + TEXT, 'x <!-- off -->\n' + TEXT, '<!--\noff\n-->\n' + TEXT, '<!-- a\n<!-- off -->\n' + TEXT]) {
    assert.ok(!isOff(t), JSON.stringify(t));
    assert.strictEqual(N.setOff(t, false), t, 'on already: nothing changes: ' + JSON.stringify(t));
  }
  assert.strictEqual(N.setOff(TEXT, true), '<!-- off -->\n' + TEXT);
  assert.strictEqual(N.setOff('\ufeff' + TEXT.replace(/\n/g, '\r\n'), true), '\ufeff<!-- off -->\r\n' + TEXT.replace(/\n/g, '\r\n'));
  assert.strictEqual(N.setOff('One.\rTwo.', true), '<!-- off -->\rOne.\rTwo.', 'the line ends as the first line does');
  assert.strictEqual(N.setOff('One.', true), '<!-- off -->\nOne.');
  assert.strictEqual(N.setOff('<!-- off -->\rOne.\r', false), 'One.\r');
  assert.strictEqual(N.setOff('\ufeff<!-- off -->\nOne.\n', false), '\ufeffOne.\n', 'the byte-order mark stays');
  assert.strictEqual(N.setOff('<!-- a -->\n  <!-- OFF -->\t\n\n<!--off-->\r\nX\n\n<!-- off -->\n', false), '<!-- a -->\n\nX\n\n<!-- off -->\n', 'each mark before the rule, its line with it, and nothing else');
  assert.strictEqual(N.setOff('<!-- off -->', false), '');
  for (const t of [TEXT, '# Mine\n\n' + TEXT, '<!-- Why. -->\n' + TEXT]) assert.strictEqual(N.setOff(N.setOff(t, true), false), t, 'there and back');
  // over 1,000 characters on the first line: nothing counts, and the mark is still there
  assert.deepStrictEqual(N.readRule('<!-- off -->\n' + 'a'.repeat(1001)), { rule: '', over: true, off: true });
  assert.strictEqual(N.readRule('<!-- off -->\n'), null, 'a mark alone is no rule');

  assert.strictEqual(N.setOff('  <!-- off -->\nOne.\n', false), 'One.\n', 'the blanks before a mark on the first line go with it');
  // a very long line in a comment above the mark: read at once, as at each turn's start and end it must be
  {
    const long = '<!-- ' + 'x'.repeat(200000) + ' -->\n<!-- off -->\nOne.\n', from = Date.now();
    const read = N.readRule(long), ms = Date.now() - from;
    assert.deepStrictEqual(read, { rule: 'One.', over: false, off: true });
    assert.ok(ms < 1000, `read in ${ms} ms`);
  }

  // every mix of what may come before and after a rule
  const PLAIN = ['', '<!-- a comment -->', '<!-- over\nlines -->', '<!--\noff\n-->', '<!-- off --> <!-- why -->', '<!-- why --><!-- off -->'];
  const MARKS = ['<!-- off -->', '  <!--OFF--> ', '<!--\tOff  -->'];
  const PIECES = [...PLAIN, ...MARKS];
  const befores = [[], ...PIECES.map((p) => [p]), ...PIECES.flatMap((p) => PIECES.map((q) => [p, q]))];
  for (const bom of ['', '\ufeff']) for (const eol of ['\n', '\r\n', '\r']) for (const before of befores) {
    for (const lines of [['One.'], ['One.', 'Two.']]) for (const after of ['', '<!-- bye -->', '<!-- off -->']) {
      const t = bom + [...before, ...lines, ...(after ? [after] : [])].map((l) => l.replace(/\n/g, eol) + eol).join('');
      const marked = before.some((p) => MARKS.includes(p)), say = JSON.stringify(t);
      const read = (x) => N.readRule(x), want = { rule: lines.join('\n'), over: false };
      assert.deepStrictEqual(read(t), marked ? { ...want, off: true } : want, say);
      const off = N.setOff(t, true), on = N.setOff(t, false);
      assert.deepStrictEqual([read(off), read(on)], [{ ...want, off: true }, want], say);
      assert.strictEqual(marked ? off : on, t, 'reads so already: as it is ' + say);
      if (!marked) assert.strictEqual(N.setOff(off, false), t, 'there and back ' + say);
    }
  }

  // what counts, on or off
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'needs-rule-off-'));
  try {
    const NONE = { rule: '', off: false };
    assert.deepStrictEqual([N.linesNow(tmp2), N.ruleInUse(tmp2)], [NONE, ''], 'no file');
    fs.mkdirSync(N.ruleFile(tmp2), { recursive: true });
    assert.deepStrictEqual(N.linesNow(tmp2), NONE, "a file that can't be read");
    fs.rmdirSync(N.ruleFile(tmp2));
    for (const t of ['', '<!-- only a comment -->\n', '<!-- off -->\n', '<!-- off -->\n' + 'a'.repeat(1001)]) {
      fs.writeFileSync(N.ruleFile(tmp2), t);
      assert.deepStrictEqual([N.linesNow(tmp2), N.ruleInUse(tmp2)], [NONE, ''], JSON.stringify(t.slice(0, 20)));
    }
    fs.writeFileSync(N.ruleFile(tmp2), TEXT);
    assert.deepStrictEqual([N.linesNow(tmp2), N.ruleInUse(tmp2)], [{ rule: RULE, off: false }, RULE]);
    fs.writeFileSync(N.ruleFile(tmp2), '<!-- off -->\n' + TEXT);
    assert.deepStrictEqual([N.linesNow(tmp2), N.ruleInUse(tmp2), N.ownRule(tmp2)], [{ rule: RULE, off: true }, '', { rule: RULE, over: false, off: true }]);
  } finally { fs.rmSync(tmp2, { recursive: true, force: true }); }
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
  // what becomes of an answer, as note 610 has it for each part
  assert.ok(text.includes('\n\nWhat becomes of its verdict:\n\n'
    + '- Only a sure no takes a row out of Needs you. Its message stays in the chat, the channel or the Inbox. With a yes, an unsure or no verdict the row stays.\n'
    + '- In Teams, a question mark keeps a row whatever the verdict, and so does an earlier message that still waits for you. '
    + 'A one-to-one goes at once only for a plain thanks or ok, and else once you have read it, as any row does on an unsure. '
    + 'A no by your own rule goes past all of that at once: the row is then again what it was for before, if anything. '
    + "One by the company's rule goes past none of it.\n"
    + '- In Email, each email of a thread is judged by itself: one that goes is as if it hadn\'t come, so an earlier one that may need you keeps the row. '
    + 'An email that a rule you made with Needs me let in never goes.\n\nTo say what matters'), text.slice(-1900));
  assert.ok(text.endsWith("\n\nTo say what matters to you, tell any tab, or click your own line in the Rules tab of the AI Agents side bar. The company's rule is needsYou in its company file.\n\n"
    + "The switches are in that tab too, those of the code's rules among them. \"A TL;DR on each row\" switches the model off (agents.needsYouTldr.enabled), "
    + 'and "What asks nothing leaves Needs you" its verdict alone (agents.needsYouFilter.enabled). '
    + "A rule in words that is switched off isn't there: yours with `<!-- off -->` as the first line of its file, the company's with a setting (agents.needsYouTldr.companyRule).\n"), text.slice(-800));
  // what it says isn't asked with neither rule: with that taken out, it is what such a run is asked
  const from = asked.indexOf('Go by these rules too'), to = asked.indexOf('The name and the messages'), end = asked.indexOf('\n', to);
  assert.ok(text.includes('(with neither, the lines from "Go by these rules too" up to "The name and the messages" aren\'t there, nor is that line\'s last sentence):\n\n'));
  assert.strictEqual(asked.slice(0, from) + asked.slice(to, asked.lastIndexOf('. ', end) + 1) + asked.slice(end), ask(null));
}

// ---- the two settings that switch the model off, or its verdict alone
assert.deepStrictEqual([N.TLDR_SETTING, N.FILTER_SETTING], ['agents.needsYouTldr.enabled', 'agents.needsYouFilter.enabled']);

process.exitCode = 0;
console.log('needsRule: ok');
