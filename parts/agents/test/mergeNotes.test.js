'use strict';
// What a chat is told of a pull request of its own that was merged (src/mergeNotes.js, note 212): how that is kept
// until a message goes there, and its words; and what an older version's way of telling it has left in a chat.
// a run that stops before it prints 'MERGE NOTES OK' fails
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-merges-'));
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { keep, take, told, modelBehind } = require('../src/mergeNotes');

const same = assert.deepStrictEqual;
const PR = (n) => `https://github.com/acme/app/pull/${n}`, merge = (n, at) => ({ url: PR(n), at });
/** The folder of a machine that has kept none yet: it isn't there. */
const folder = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'merges-')), 'agentic-works', 'merges-to-tell');
const never = (why) => { throw new Error(why); };

// ---- kept, then taken
{
  const dir = folder();
  same([['s1', merge(12, 30)], ['s2', merge(13, 20)], ['s1', merge(14, 10)], ['s3', merge(15, 1)]].map(([id, x]) => keep(dir, id, x, never)), [true, true, true, true]);
  // the other windows read it as it is
  same(fs.readFileSync(path.join(dir, 's1'), 'utf8'), `{"url":"${PR(12)}","at":30}\n{"url":"${PR(14)}","at":10}\n`);
  same(take(dir, ['s1', 'none', 's2'], never), [merge(14, 10), merge(13, 20), merge(12, 30)], 'of all of them, the oldest first');
  same([take(dir, ['s1', 's2'], never), fs.readdirSync(dir)], [[], ['s3']], "no window tells it again, and another session's stay");
}
// one is taken by one window alone, and what is kept there meanwhile is for the next that takes it
for (const step of ['readFileSync', 'unlinkSync']) {
  const dir = folder(), does = fs[step]; let another; keep(dir, 's1', merge(12, 1), never);
  fs[step] = (...x) => { fs[step] = does; another = take(dir, ['s1'], never); keep(dir, 's1', merge(13, 2), never); return does(...x); };
  same([take(dir, ['s1'], never), another, take(dir, ['s1'], never), fs.readdirSync(dir)], [[merge(12, 1)], [], [merge(13, 2)], []], step);
}
// what is no such line is left out, and the others are told
{
  const dir = folder(), lines = [{ url: PR(12) }, { at: 5 }, { url: PR(12), at: '5' }, { url: 'https://github.com/acme/app', at: 5 }, { ...merge(13, 5), more: 1 }].map((x) => JSON.stringify(x));
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 's1'), ['', 'null', '7', '[]', ...lines, lines.at(-1).slice(0, 20)].join('\n')); same(take(dir, ['s1'], never), [merge(13, 5)]);
}
// one that is there and can't be renamed, or can't be read then, is left out too, and the reason is said: a folder has
// the name that it would have, or its own
{
  const dir = folder(), why = []; for (const n of [1, 2, 3]) keep(dir, `s${n}`, merge(n, n), never);
  fs.mkdirSync(path.join(dir, `s1.${process.pid}`)); fs.unlinkSync(path.join(dir, 's2')); fs.mkdirSync(path.join(dir, 's2'));
  same([take(dir, ['s1', 's2', 's3'], (x) => why.push(x)), why.map((x) => /^EISDIR: .*, (\w+)/.exec(x)[1])], [[merge(3, 3)], ['rename', 'read']]);
}
// with none kept there is no folder either, and none is made
{ const dir = folder(); same([take(dir, ['s1'], never), fs.existsSync(path.dirname(dir))], [[], false]); }
// a folder that can't be made: here its name is a file's
{
  const dir = folder(), why = []; fs.mkdirSync(path.dirname(dir)); fs.writeFileSync(dir, '');
  same([keep(dir, 's1', merge(12, 1), (x) => why.push(x)), why.length], [false, 1]); assert.match(why[0], /^EEXIST/);
}

// ---- in what words: the time, and on another day than its own the date as well
{
  const at = (...x) => new Date(2026, ...x).getTime(), says = (when, now) => { const { line, sentence } = told(merge(12, when), now); return [line, sentence]; };
  const words = (time) => [`acme/app#12 was merged (${time})`, `For the record: PR acme/app#12 (${PR(12)}) was merged at ${time}.`];
  same(says(at(11, 28, 9, 5), at(11, 28, 15, 46)), words('09:05'));
  const last = at(11, 28, 23, 59, 59, 999), first = last + 1;
  same(says(last, last), words('23:59')); same(says(last, first), words('2026-12-28 23:59')); same(says(first, at(11, 29, 23, 59)), words('00:00'));
  same(says(at(0, 2, 3, 4), at(1, 2, 3, 4)), words('2026-01-02 03:04'));
}

// ---- what an older version has left at a chat's end: its own note, answered by Haiku. The model of the chat's own
// last answer before that, by the lines of the record as Claude Code writes them
{
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'merges-')), 'sess-1.jsonl'), OPUS = 'claude-opus-5-5', WIDE = `${OPUS}[1m]`, HAIKU = 'claude-haiku-5-5';
  const NOTE = `For the record: PR acme/app#12 (${PR(12)}) was merged at 10:37 (via kestrel). Don't do anything about it now; reply only 'Noted.'`;
  const text = (words) => ({ type: 'text', text: words }), thinking = { type: 'thinking', thinking: 'To be noted.' }; let ids = 0;
  const asked = (content, more) => ({ type: 'user', message: { role: 'user', content }, ...more });
  const answered = (content, model, more) => ({ type: 'assistant', message: { id: `msg-${++ids}`, model, content: [].concat(content) }, ...more });
  const behind = (...records) => { fs.writeFileSync(file, records.flat().map((r) => (typeof r === 'string' ? r : JSON.stringify(r)) + '\n').join('')); return modelBehind(file); };
  const own = [asked('hello'), answered(text('Done.'), OPUS, { requestedModel: WIDE })], note = asked(NOTE), noted = answered(text('Noted.'), HAIKU, { requestedModel: HAIKU });

  same(behind(own, note, noted), WIDE, 'one note');
  same(behind(own, asked([text(NOTE)]), noted, note, answered([thinking, text('Noted.')], HAIKU)), WIDE, 'two');
  same(behind(asked('hello'), answered(text('Done.'), OPUS), note, noted), OPUS, 'what it was asked of may not be there');
  same([behind(own), behind(own, note, noted, asked('and now?'), answered(text('This.'), HAIKU))], ['', ''], 'none, or a turn since');
  // words of his own, whatever they are like, that were answered in the same way
  for (const his of ['Keep that in mind.', `${NOTE} Thanks.`, `So: ${NOTE}`, NOTE.replace(' (via kestrel)', ''), `${NOTE.split('. ')[0]}.\n\nand now?`]) same(behind(own, asked(his), noted), '', his);
  // the note is known by its own words: it may have been answered in others, or by two answers
  const freely = answered(text('I can do nothing.'), HAIKU);
  same([behind(own, note, freely), behind(own, note, freely, noted), behind(own, note, noted, freely), behind(own, note, freely, note, noted)], [WIDE, WIDE, WIDE, WIDE]);
  same(behind(asked('Keep that in mind.'), answered(text('Noted.'), OPUS), note, noted), OPUS, 'an answer of its own in that word');
  // of the chat's own last turn it is the last answer's, where that had an earlier one by another model
  same(behind(asked('hello'), answered(text('Let me see.'), HAIKU), answered(text('Done.'), OPUS), note, noted), OPUS);
  // what has had no answer, before it or since: of a turn that failed, or that he stopped
  const stopped = [asked('and now?'), asked([text('[Request interrupted by user]')])];
  same([behind(own, note, noted, stopped), behind(own, stopped, note, noted)], [WIDE, WIDE]);
  // an answer may be in several records; and a sub-agent's words are in the same file, as are Claude Code's own
  const others = [answered(text('Sub.'), HAIKU, { isSidechain: true }), asked('Sub?', { isSidechain: true }), answered(text('Login expired.'), '<synthetic>'), answered(text('Goes on.'), HAIKU, { isMeta: true }),
    asked('Reminder.', { isMeta: true }), asked('This session is continued.', { isCompactSummary: true }), { type: 'system', content: 'x' }, '{"type":"assistant","mess', ''];
  for (const x of others) same(behind(own, x, note, x, { ...noted, message: { ...noted.message, content: [thinking] } }, x, noted, x), WIDE, JSON.stringify(x));
  // no more than the last 1 MB is looked at
  for (const [size, model] of [[1000000, WIDE], [1024 * 1024, '']]) same(behind(own, { type: 'system', content: 'x'.repeat(size) }, note, noted), model, `${size}`);
  same([modelBehind(`${file}.none`), modelBehind(undefined)], ['', ''], 'no file');
}

process.exitCode = 0;
console.log('MERGE NOTES OK');
