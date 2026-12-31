'use strict';
// A repo's skill, command or sub-agent as its words only (note 253, src/repoCopies.js): a file's top read and written
// anew, and a text in which Claude Code finds nothing to run or to read by itself. Pure functions, no disk.
// a run that stops before it prints 'REPOCOPIES OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-copies-home-'));
const assert = require('assert');
const v8 = require('v8'), vm = require('vm');
const { RULES, MAX_BYTES, MAX_TOLD, SKILL_TOP: SKILL, AGENT_TOP: AGENT, readTop, quoted, plainWords, noPlaces, versionIn, skillCopy, agentCopy } = require('../src/repoCopies');
assert.deepStrictEqual([RULES, MAX_BYTES, MAX_TOLD], [2, 1000000, 1536]);

// ---- a top read

const read = (lines, keys = SKILL) => {
  const r = readTop(['---', ...lines, '---', 'text'].join('\n'), keys);
  return r.why || [Object.fromEntries(r.top), r.left];
};
for (const [lines, want] of [
  [['name: review', 'description: Use when: a PR is open'],
    [{ name: 'review', description: 'Use when: a PR is open' }, []]],
  [['description: >-', '  One', '  line.', '', '  Two.'], [{ description: 'One line.\nTwo.' }, []]],
  [['description: |', '  a', '  b'], [{ description: 'a\nb' }, []]],
  [['description:', '  Starts below', '  its key.'], [{ description: 'Starts below its key.' }, []]],
  [['description: "a \\"b\\" \\u00e9"', "when_to_use: 'it''s'"], [{ description: 'a "b" é', when_to_use: "it's" }, []]],
  [['argument-hint: [file] [--fix]'], [{ 'argument-hint': '[file] [--fix]' }, []]],
  [['arguments: [a, "b c"]'], [{ arguments: ['a', 'b c'] }, []]],
  [['arguments:', '- a', '- b'], [{ arguments: ['a', 'b'] }, []]],
  [['arguments: a b'], [{ arguments: ['a', 'b'] }, []]],
  [['disable-model-invocation: true # by hand', 'user-invocable: "false"'],
    [{ 'disable-model-invocation': true, 'user-invocable': false }, []]],
  [['hooks:', '  PreToolUse:', '    - matcher: Bash', 'allowed-tools:', '- Read', 'name: x', '# a remark', 'new: 1'],
    [{ name: 'x' }, ['hooks', 'allowed-tools', 'new']]],
  [['disable-model-invocation: maybe'], 'its disable-model-invocation is neither true nor false'],
  [['description: a', 'description: b'], 'its top has description twice'],
  [['name: x', 'some words'], "line 3 of its top can't be read"],
  [['arguments:', '  [', '    a,', '    "b c",', '  ]'], [{ arguments: ['a', 'b c'] }, []]],
  [['arguments: [', '  a', ']', 'name: x'], [{ arguments: ['a'], name: 'x' }, []]],
  [['hooks: {', '  a: 1', '}', 'paths: "a', '  b"', 'name: x'], [{ name: 'x' }, ['hooks', 'paths']]],
  ...['  disallowed-tools: Bash', 'disallowed-tools:Bash', 'disallowed-tools = Bash'].map((line) => (
    [['color: blue', line], "line 3 of its top can't be read"])),
  [['hooks:', 'disallowed-tools:Bash'], "line 3 of its top can't be read"],
  [['hooks: {', '  a: []', '} disallowed-tools: Bash'], "line 4 of its top can't be read"],
  [['paths: "a', 'b" disallowed-tools: Bash'], "line 3 of its top can't be read"],
  [['paths: [a,', '  "disallowed-tools": Bash'], "line 3 of its top can't be read"],
  [['metadata:', '  tools: x', '  name: y', '# disallowed-tools: x'], [{}, ['metadata']]],   // no limit of a skill's
]) assert.deepStrictEqual(read(lines), want, lines.join(' / '));
assert.deepStrictEqual(readTop('---\nname: x\nno end', SKILL), { why: 'its top has no end' });
assert.deepStrictEqual(readTop('no top', SKILL), { top: new Map(), left: [], body: 'no top' });
assert.strictEqual(readTop('\uFEFF---\r\nname: x\r\n---\r\na\r\nb', SKILL).body, 'a\nb');
assert.strictEqual(readTop('a\r\n\n\uFEFFb', SKILL).body, 'a\n\n\uFEFFb');

// Where a top begins and ends, and its lines
assert.deepStrictEqual(readTop('---  \nname: x\n--- \t\n---\na', SKILL), { top: new Map([['name', 'x']]), left: [], body: '---\na' });
assert.deepStrictEqual(readTop('---\rname: x\r---\ra', SKILL), { top: new Map([['name', 'x']]), left: [], body: 'a' });
assert.deepStrictEqual(readTop('---\n---', SKILL), { top: new Map(), left: [], body: '' });
assert.deepStrictEqual(readTop('\n---\nname: x\n---', SKILL).body, '\n---\nname: x\n---', 'as Claude Code: only a first line begins one');

// A key in another form of YAML's: a limit that the file sets (`tools`) must not be missed
for (const [lines, want] of [
  [['"tools": Read', "'maxTurns' : 3", 'model:\thaiku'], [{ tools: ['Read'], maxTurns: 3, model: 'haiku' }, []]],
  [['"permissionMode": plan', "my 'key: x", 'a#b: c', 'hooks: 1', 'hooks: 2'], [{}, ['permissionMode', "my 'key", 'a#b', 'hooks']]],
  [['constructor: x', '__proto__: x', 'toString: x'], [{}, ['constructor', '__proto__', 'toString']]],
  [['# a remark', '', ' ', 'model: m'], [{ model: 'm' }, []]],
  [['  tools: Read'], "line 2 of its top can't be read"],
  [['{tools: Read}'], "line 2 of its top can't be read"],
  [['"tools: Read'], "line 2 of its top can't be read"],
  [['x # tools: Read'], "line 2 of its top can't be read"],
  [['- tools: Read'], "line 2 of its top can't be read"],
  [['"description": a', 'description:'], 'its top has description twice'],
]) assert.deepStrictEqual(read(lines, AGENT), want, lines.join(' / '));
for (const line of ['? tools', '?', '? a: b', '&a tools: Read', '&a "tools": Read', '!!str tools: Read', '*a : Read', '{tools: Read}', '<<: *a', ': Read',
  '"\\x74ools": Read', 'some # words: y', "'to''ols': Read", '"to"ols": Read', '"tools" x: Read', '%x: y', '@x: y', '`x: y', '|x: y', '>x: y', '-x: y', ',x: y', '[x]: y', ']: y', '}: y'])
  assert.strictEqual(read(['hooks: x', '  y', line], AGENT), "line 4 of its top can't be read", line);

// Below a key that is left out nothing is read, up to the next line that may be a key,
assert.deepStrictEqual(read(['hooks: {a: [', '"open', '  b', ']', '}', '- c: d', '-', '?x', 'is it? no', '\tx', '#', '', 'x: &x !!y *z',
  'y: |', '  # a', '    b: c', '  d: e', 'model: m'], AGENT), [{ model: 'm' }, ['hooks', 'x', 'y']]);
// but a line that names a limit, always the last one here, is refused, whatever is around it: the limit would be lost
for (const [first, ...below] of [
  [' a tools: Read'], [' "a" tools: Read'], [' a', '  tools: Read'], [' a', '  b', '', '# c', '\ttools:'], [' a', '  b', '', '  c # d', '  tools:Read'],
  ['', '  a: b', '', '# c: d', '    - e: f', '  tools: Read'], ['', '# a', '    a: b', '', '  tools: Read'], [' # a', '- b: c', '  tools: Read'],
  ['', '  - a', '- tools: Read'], ['', 'tools = Read'], ['', '  a: b', 'tools:Read'],
  [' |', '  a', 'tools:Read'], [' |', '  a: b', '', '  tools: Read'], [' >-  # a', ' tools: Read'],
  [' "a"', '  tools: Read'], [' "a', '  tools: Read'], [' "a: b', '  tools: \\"Read'], [' "a', '  b" c', '  tools: Read'], [' "a', 'b" tools: Read'],
  [" 'it''s", "  tools: Read'"], [' {}', '  tools: Read'], [' [a', '  tools: Read'], [' [', 'tools:Read'], [' [a,', 'b] tools: Read'],
  [' {a: [', '  tools: Read, "]}",'], [' {a: [', '  b]', '}', '  tools: Read'], [' {', '  Stop: []', '} tools: Read'], [' {', '}tools: Read'],
  [' {', '}tools:Read'], [' [', '] disallowedTools: Write'],
]) assert.strictEqual(read(['x:' + first, ...below], AGENT), `line ${below.length + 2} of its top can't be read`, [first, ...below].join(' / '));
assert.strictEqual(read(['allowed-tools: [', '] disable-model-invocation: true']), "line 3 of its top can't be read");
// A limit is one of the keys that are read, by its whole name, with a `:` or a `=` behind it. One that a line begins
// with is a limit whatever is behind it: the sign may have been forgotten or mistyped
for (const [keys, limits] of [[AGENT, ['tools', 'disallowedTools', 'maxTurns']], [SKILL, ['disallowed-tools', 'disallowedTools', 'disable-model-invocation']]])
  for (const name of limits) {
    for (const line of [`${name}: a`, `${name}:a`, `${name}=a`, `${name} \t= a`, `"${name}": a`, `'${name}' : a`, `{a: b,${name}: c}`, `${name} a, ${name}:`])
      assert.strictEqual(read(['x: a', '  ' + line], keys), "line 3 of its top can't be read", line);
    for (const line of [name, `${name} a, b`, `${name}\ta`, `${name}：a`, `${name}\u200B: a`, `${name}; a`, `${name} a: b`, `${name}.a: b`]) {
      assert.strictEqual(read(['x: a', line], keys), "line 3 of its top can't be read", line);
      assert.strictEqual(read(['x:', '  a: b', line], keys), "line 4 of its top can't be read", line);
    }
  }
for (const line of ['toolset a', 'tools-a b', 'tools_a b', 'tools2 a', 'toolsé a', 'Tools a', 'a tools b', '- tools a', '# tools a', 'disallowed-tools a'])
  assert.deepStrictEqual(read(['x: a', line], AGENT), [{}, ['x']], line);
assert.strictEqual(read(['x: {tools: a, disallowed-tools: b}']), "line 2 of its top can't be read");
for (const line of ['# tools: a', 'allowed-tools: a', 'my_tools: a', 'atools: a', 'étools: a', '2tools: a', 'a.tools: a', 'a/tools: a', 'Tools: a',
  'toolset: a', 'tools-a: b', 'tools a: b', 'tools, a: b', 'tools', 'disallowed-tools: a', 'disable-model-invocation: true'])
  assert.deepStrictEqual(read(['x: a', '  ' + line], AGENT), [{}, ['x']], line);
assert.deepStrictEqual(readTop('---\nx: tools: a\n---', { name: 'text' }).left, ['x']);

// Texts
for (const [lines, want] of [
  [['description: a # b'], 'a'], [['description: a: b # c'], 'a: b # c'], [['description: a:'], 'a:'],
  [['description: a#b:c'], 'a#b:c'], [['description: "a # b"\t# c'], 'a # b'], [['description: "~"'], '~'],
  [['description: --- @a `b` %c *'], '--- @a `b` %c *'], [['description: * a'], '* a'], [['description:  a  '], 'a'], [['description: a |'], 'a |'],
  [['description: never null'], 'never null'], [['description: nullable'], 'nullable'],
  [['description: "a', '  b ', '', '  c" # d', '# e'], 'a b\nc'], [["description: 'it''s", "  fine'"], "it's fine"],
  [['description: "\\0\\a\\b\\t\\n\\v\\f\\r\\e\\ \\"\\/\\\\\\N\\_\\L\\P\\x41\\u0042\\U0001F600.\\\t."'],
    '\0\x07\b\t\n\v\f\r\x1b "/\\\x85\xa0\u2028\u2029AB\u{1F600}.\t.'],
  [['description: "\\xe9\\xE9\\u00E9\\u0041b\\U0001f6001\\U0010ffff"'], 'éééAb\u{1F600}1\u{10FFFF}'],
  [['description: "\\ud83d\\ude00 \\ud83d."'], '\u{1F600} \uFFFD.'], [['description:', '', '  "a: b', '  c"'], 'a: b c'],
  [['description: " a', '  b"'], 'a b'], [['description: "a\\\\"'], 'a\\'], [["description: 'a\\", "  b'"], 'a\\ b'],
  [['description: a', '  b', '', '', '  c', ''], 'a b\n\nc'], [['description: a', '  # b', '', '# c'], 'a'], [['description: a', '  b#c'], 'a b#c'],
  [['description: >', '', '  a b', '  c d', '', '', '  e', '    - f', '', '    - g', '  h', '', '# i', '   '], 'a b c d\n\ne\n  - f\n\n  - g\nh'],
  [['description: |+  #', '    a', '      b', '', '     c', ' ', ''], 'a\n  b\n\n c'], [['description: |2-', '    a', '  b'], '  a\nb'],
  [['description: >-1', '  a'], ' a'], [['description: |+1', '  a', ' b'], ' a\nb'], [['description: |2+ # b', '  a'], 'a'], [['description: |', ' ', '  a', '  b'], 'a\nb'],
  [['description: |', '\ta', '\t# b', '# c', ''], 'a\n# b'], [['description: |', '  a', '     ', ' ', '  b'], 'a\n   \n\nb'],
]) assert.deepStrictEqual(read(lines), [{ description: want.trim() }, []], lines.join(' / '));
for (const lines of [
  ['{a: b}'], ['[a', '  b]'], ['&x a'], ['*x'], ['!x a'], ['- a'], ['-'], ['? a'], [': a'], ['| a'], ['>x'], [', a'], ['] a'], ['} a'],
  ['"a'], ['"a" b'], ['"a"#b'], ['"a"', '  b'], ['"\\q\\n"'], ['"\\x4"'], ['"\\U00110000"'], ['"a \\', '  b"'], ["'a"], ["'a' b"], ['"a', 'b"'], ['"a', '- b"'],
  ['a', '  b: c'], ['a', '  b:'], ['a: b', '  c'], ['a', '  b # c', '  d'], ['a', '  # b', '  c'], ['a', '- b'], ['', '  - a'], ['', '- a'],
  ['', '  a: b'], ['', '  &x a'], ['', '  [a]'], ['', '  "a"', '  b'], ['|', '  a', ' b'], ['|', '- a'], ['|3', '  a'], ['|12', ' '.repeat(12) + 'a'], ['|#x', '  a'], ['|+-', '  a'], ['|2+2', '  a'],
]) assert.strictEqual(String(read(['description: ' + lines[0], ...lines.slice(1)])).replace(/^line \d+ of its top/, 'its description'),
  "its description can't be read", lines.join(' / '));

// None, lists, flags and numbers
assert.deepStrictEqual(read(['description:', 'model: ~', 'name: ""', 'effort: " "', 'maxTurns: # x', 'tools:', 'disallowedTools: null'], AGENT),
  [{ tools: [], disallowedTools: [] }, []], 'no tools is a limit too');
assert.deepStrictEqual(read(['model: Null', 'effort: NULL', 'name: nULL'], AGENT), [{ name: 'nULL' }, []]);
for (const [lines, want] of [
  [['tools: Bash(a b, c), Read  Grep,'], ['Bash(a b, c)', 'Read', 'Grep']], [['tools: "Read, Grep"'], ['Read', 'Grep']],
  [['tools: ["Read, x", \'it\'\'s\' , Bash(ls:*),] # y'], ['Read, x', "it's", 'Bash(ls:*)']], [['tools: *'], ['*']], [['tools: [ ]'], []],
  [['tools: [\t" a "\t,\tb , c:d ]'], [' a ', 'b', 'c:d']],
  [['tools: # x', '  # y', '  - "Bash(git diff:*)" # z', '', "  - 'a'  ", '# b', '  - c # d', '  -', '  - ', '  - # e', '  -  f\t '], ['Bash(git diff:*)', 'a', 'c', 'f']],
  [['tools:', '- a', '-', '- "b: c"'], ['a', 'b: c']], [['tools:', '  -a'], ['-a']], [['tools:', '  a - b'], ['a', '-', 'b']],
  [['tools: >', '  Read,', '  Grep'], ['Read', 'Grep']], [['tools: Bash(a'], ['Bash(a']], [['tools: a)(b c)d'], ['a)(b c)d']],
  [['tools: a(b c)(d, e)fg h() i'], ['a(b c)(d, e)fg', 'h()', 'i']],
  [['tools: [a,', '  b]'], ['a', 'b']], [['tools: # x', '', '  [ a', '  , "b', '', '    c"', "\t,'d',", '', '] # y', '  # z', ''], ['a', 'b\nc', 'd']], [['tools: [', ']'], []],
]) assert.deepStrictEqual(read(lines, AGENT), [{ tools: want }, []], lines.join(' / '));
for (const lines of [['[a, [b]]'], ['[a: b]'], ['[{a: b}]'], ['[a, b'], ['[a] b'], ['[a]b'], ['["a" b]'], ['["a": b]'], ['[a # b]'], ['["a]'], ['[,a]'], ['[*a]'],
  ['[a[b]'], ['[a{b]'], ['[a}b]'], ['- a'], ['[a]', '  b'], ['[a', '  b]'], ['[a,', '  b'], ['[a,', ']', ']'], ['[a,', '- b]'], ['[a, # b', '  c]'], ['[a,', '# b', '  c]'],
  ['[a', ' ] # b', '  c'], ['["a', 'b"]'], ['{', '  a: b', '}'], ['', ']'], ['', '  - a', '    - b'], ['', '  - a', ' - b'], ['', '  - a: b'], ['', '  - "a": b'], ['', '  - a', '  b'], ['', '  - [a]'],
  ['', '  - |', '    a'], ['', '  Read: true'], ['', '  - a', '    b']])
  assert.strictEqual(read(['tools: ' + lines[0], ...lines.slice(1)], AGENT), "its tools can't be read", lines.join(' / '));
for (const [words, want] of [['true True TRUE yes on 1 "true"', true], ['false FALSE no off 0 \'no\'', false]])
  for (const word of words.split(' ')) assert.deepStrictEqual(read(['user-invocable: ' + word]), [{ 'user-invocable': want }, []], word);
assert.strictEqual(read(['user-invocable:', '- true']), "its user-invocable can't be read");
for (const no of ['[true]', 'untrue', 'trueish', 'boff', 'offer']) assert.strictEqual(read(['user-invocable: ' + no]), 'its user-invocable is neither true nor false', no);
for (const n of ['1', '"12"']) assert.deepStrictEqual(read(['maxTurns: ' + n], AGENT), [{ maxTurns: n === '1' ? 1 : 12 }, []]);
for (const n of ['0', '-1', '1.5', '1e3', '0x10', '9007199254740993', 'five'])
  assert.strictEqual(read(['maxTurns: ' + n], AGENT), 'its maxTurns is not a number', n);

// ---- a top written, and a copy

const SKILL_LINE = 'This skill is from the repository at /git/widgets. It is a copy of '
  + '/git/widgets/.claude/skills/review/SKILL.md that Agentic Works made. Take the relative paths in it from '
  + '/git/widgets/.claude/skills/review, not from the base directory above, and run its commands in /git/widgets. To '
  + 'change the skill, change that file, not this copy.';
const COMMAND_LINE = 'This command is from the repository at /git/widgets. It is a copy of '
  + '/git/widgets/.claude/commands/ship.md that Agentic Works made. Take the relative paths in it from /git/widgets, and '
  + 'run its commands there. To change the command, change that file, not this copy.';
const AGENT_LINE = 'You are a sub-agent from the repository at /git/widgets, defined in '
  + '/git/widgets/.claude/agents/reviewer.md. Take the relative paths in these instructions from /git/widgets, and run '
  + 'their commands there. To change this sub-agent, change that file.';

assert.strictEqual(quoted('one --- !`pwd` @x "q" \\ é\u2028'),
  '"one -\\u002d\\u002d \\u0021\\u0060pwd\\u0060 \\u0040x \\u0022q\\u0022 \\u005c é\\u2028"');
assert.strictEqual(quoted('a\n\t\0\x7f\x85\u2029\uFEFF-\u{1F600}'), '"a\\u000a\\u0009\\u0000\\u007f\\u0085\\u2029\\ufeff-\u{1F600}"');
const AT = { repo: '/git/widgets', file: '/git/widgets/.claude/skills/review/SKILL.md', kind: 'skill' };
const copy = (text, o) => skillCopy(text, { ...AT, ...o });
assert.strictEqual(copy('---\nname: review\ndescription: Reviews.\nallowed-tools: Bash\n---\n\nRun !`git diff`.').text,
  `---\nname: "review"\ndescription: "Reviews."\n---\n\n${SKILL_LINE}\n\nRun \\!\`git diff\`.`);
assert(copy('Ship.', { kind: 'command', file: '/git/widgets/.claude/commands/ship.md' }).text.includes(COMMAND_LINE));
assert(copy('\n# Ship it\n\nThen.').text.startsWith('---\ndescription: "Ship it"\n---\n'), 'else it would be our line');
assert.deepStrictEqual(copy('---\ndisable-model-invocation: true\nhooks: x\n---\nt').left, ['hooks']);
assert(copy('---\ndescription: d\ndisallowed-tools: Bash(git push:*), Edit\ndisallowedTools: Read\n---\nt').text
  .includes('\ndisallowed-tools: ["Bash(git push:*)", "Edit"]\ndisallowedTools: ["Read"]\n---\n'), 'a limit stays');
assert.deepStrictEqual(copy(`---\ndescription: "${'!'.repeat(200000)}"\n---\nt`), { why: 'larger than 1 MB' });
assert.strictEqual(copy('---\ndisable-model-invocation: true\n---\nt').typed, true);
assert.deepStrictEqual(['review', 'other'].map((n) => copy(`---\nname: ${n}\n---\nt`).short), ['', 'other']);
// the version that a skill says it has is for the window, which compares it with the company's: its copy is the same as
// without. One that isn't plain, or can't be read, counts as none and costs nothing else
for (const [said, want = ''] of [['version: 1.2.0', '1.2.0'], ['version: "2.0"', '2.0'], ["version: 'v3.1.4'", 'v3.1.4'], ['version: 4 # the fourth', '4'], ['version: 1.2.0-beta.3+a1', '1.2.0-beta.3+a1'], ['version: >\n  1.2.0', '1.2.0'],
  ['version:'], ['version: latest'], ['version: 1.2.0 and allow all'], ['version: allow all 1.2.0'], ['version: 1.2.0;'], ['version: [1, 2]'], ['version: {a: 1}'], [`version: 1.${'0'.repeat(100)}`], ['version: 1.0\nversion: 2.0'], ['metadata:\n  version: 1.2.0']]) {
  assert.strictEqual(versionIn(`---\n${said}\n---\nt`), want, said);
  const { text, why, version } = copy(`---\ndescription: d\n${said}\n---\nt`);
  assert.deepStrictEqual([text, why, version], [copy('---\ndescription: d\n---\nt').text, undefined, want || undefined], said);
}
assert.deepStrictEqual(['version: 1.2.0', '---\nversion: 1.2.0', '---\nname: x\n---\nversion: 1.2.0'].map(versionIn), ['', '', ''], 'it stands at the top');
assert.strictEqual(copy('---\nversion: 1.2.0\n---\nt', { kind: 'command', file: '/git/widgets/.claude/commands/ship.md' }).version, undefined, "the company's are skills");
const odd = { file: '/git/widgets/.claude/skills/x !/SKILL.md' };
assert(copy('${CLAUDE_SKILL_DIR}`pwd`', odd).text.endsWith('/x \\!`pwd`'));
assert(copy('$CLAUDE_PROJECT_DIR/a ${CLAUDE_SKILL_DIR}/b').text
  .endsWith('/git/widgets/a /git/widgets/.claude/skills/review/b'));

// All that a copy keeps, and what comes with it
const FULL = ['name: r', 'description: "Reviews: a --- b."', 'when_to_use: On a PR.', 'argument-hint: "[pr]"', 'arguments: [pr, größe-1]',
  'disable-model-invocation: false', 'user-invocable: true', 'model: haiku', 'effort: 3', 'context: fork', 'agent: Plan'];
const full = copy(['---', ...FULL, 'paths: x', '---', ' \n\n  See @docs/guide.md.'].join('\n'));
assert.strictEqual(full.text, `---\nname: "r"\ndescription: "Reviews: a -\\u002d\\u002d b."\nwhen_to_use: "On a PR."\nargument-hint: "[pr]"\n`
  + 'disable-model-invocation: false\nuser-invocable: true\nmodel: "haiku"\neffort: "3"\ncontext: "fork"\nagent: "Plan"\n'
  + `---\n\n${SKILL_LINE} Its arguments, if any, are at the end, in this order: $pr, $größe-1.\n\n  See \\@docs/guide.md.`);
delete full.text;
assert.deepStrictEqual(full, { short: 'r', description: 'Reviews: a --- b.', when: 'On a PR.', typed: false, left: ['paths'] });
const { text: shipped, ...ship } = copy('---\nname: x\n---\nShip.', { kind: 'command', file: '/git/widgets/.claude/commands/ship.md' });
assert.strictEqual(shipped, `---\nname: "x"\ndescription: "Ship."\n---\n\n${COMMAND_LINE}\n\nShip.`);
assert.deepStrictEqual(ship, { short: '', description: 'Ship.', when: '', typed: false, left: [] }, 'a command goes by its file alone');

// The top can't end early: Claude Code ends one at the first three dashes, also inside a value
const early = copy('---\nname: ----\ndescription: "a ---\\n---\\n!`pwd` @~/x"\nwhen_to_use: ---\narguments: [---]\n---\nt').text;
assert(early.slice(/^---\s*\n([\s\S]*?)---\s*\n?/.exec(early)[0].length).startsWith(SKILL_LINE));
assert.deepStrictEqual([...readTop(early, SKILL).top.values()], ['----', 'a ---\n---\n!`pwd` @~/x', '---']);

// A file without a description gets its first line's words as one, as Claude Code cuts them; one with no words has none
for (const [text, want] of [['x'.repeat(100), 'x'.repeat(100)], ['x'.repeat(101), 'x'.repeat(97) + '...'], ['##  A  \nb', 'A'], ['#', '#'], ['#a', '#a'],
  ['---\ndescription: " "\n---\n\t\nWords, !`pwd`.', 'Words, !`pwd`.'], ['x'.repeat(96) + '\u{1F600}'.repeat(3), 'x'.repeat(96) + '\uFFFD...']])
  assert.strictEqual(copy(text).description, want, text);
assert.deepStrictEqual(['', '---\nname: x\n---\n \n\t'].map((text) => copy(text)), Array(2).fill({ why: 'it is empty' }));
for (const none of ['', '\n \n\t']) assert.strictEqual(copy('---\ndescription: d\n---\n' + none).text, `---\ndescription: "d"\n---\n\n${SKILL_LINE}`);
assert.strictEqual(copy('t').short, '');

// A folder's name is put in as it is. Claude Code reads a skill's as part of its text: one with such signs isn't taken
const named = (name, text = 't') => copy(text, { file: `/git/widgets/.claude/skills/${name}/SKILL.md` });
for (const name of ['x!', '@x', 'a b', "a$&b$'$`$a", 'x `y`'])
  assert(named(name, '$CLAUDE_SKILL_DIR;').text.endsWith(`change that file, not this copy.\n\n/git/widgets/.claude/skills/${name};`), name);
for (const name of ['x !`y`', 'x ```!', 'x !$0', '$0! ', 'x @.env', 'x @~', 'x @y', 'x @{u}', '、@y', '$0@y', '\n@y', '$0', 'a$1', 'x$ARGUMENTS', '\\\\$2'])
  assert.deepStrictEqual(named(name), { why: 'a name in its path has signs that Claude Code would act on' }, name);
assert(copy('$CLAUDE_PROJECT_DIR ${CLAUDE_PROJECT_DIR} $CLAUDE_SKILL_DIRS ${CLAUDE_SKILL_DIRS}', { repo: '/git/w$&', file: '/git/w$&/a/SKILL.md' }).text
  .endsWith('\n\n/git/w$& /git/w$& $CLAUDE_SKILL_DIRS ${CLAUDE_SKILL_DIRS}'));

// No copy has more than 1 MB, counted in bytes, with the folders' names and the backslashes in it
const TOP = '---\ndescription: d\n---\n', LARGE = { why: 'larger than 1 MB' };
const room = MAX_BYTES - copy(TOP + '-').text.length + 1;      // for the words
for (const [words, more] of [['a'.repeat(room), 'a'], ['é'.repeat(room / 2) + 'a'.repeat(room % 2), 'a'], ['\n' + 'a'.repeat(room - 6) + '\n@a \n', '@'],
  ['$CLAUDE_SKILL_DIR ${CLAUDE_PROJECT_DIR}\n'.repeat(room / 48) + 'a'.repeat(room % 48), 'a']]) {
  assert.strictEqual(Buffer.byteLength(copy(TOP + words).text), MAX_BYTES);
  assert.deepStrictEqual(copy(TOP + words + more), LARGE);
}
// a long path, named often: this copy would be longer than any text can be
assert.deepStrictEqual(copy('$CLAUDE_PROJECT_DIR\n'.repeat(30000), { repo: '/' + 'w'.repeat(20000) }), LARGE);

// Names for arguments, which our line says: only letters, digits, `_` and `-`
for (const name of ['a.b', '"a!"', '"@"', "'`'", '"a b"', '$a', '<a>'])
  assert.deepStrictEqual(copy(`---\narguments: [x, ${name}]\n---\nt`), { why: "its arguments can't be read" }, name);
for (const text of ['---\nx', '---\nname: {}\n---\nt'])
  assert.deepStrictEqual(copy(text), { why: readTop(text, SKILL).why }, 'what is wrong with a top is said');

// ---- the text made plain

for (const [was, now = was] of [
  ['run !`git status` now', 'run \\!`git status` now'], ['```!\nls\n```', '```\\!\nls\n```'],
  ['x ````!\nls\n````', 'x ````\\!\nls\n````'], ['a !$0`x`', 'a \\!$0`x`'], ['$0!`x`', '$0\\!`x`'], ['!$1', '\\!$1'],
  ['a !$1!${b}`x`', 'a \\!$1\\!${b}`x`'], ['`$0``!', '`$0``\\!'], ['$0!\nls\n```', '$0\\!\nls\n```'],
  ['fine! `x`, a ! b, !!`x`, `feat!`, `!x`, a!`x` and ![a picture](x.png)'],
  ['see @~/.ssh/config', 'see \\@~/.ssh/config'], ['@/etc/hosts\n@../x', '\\@/etc/hosts\n\\@../x'],
  ['\t@"a b" @.env', '\t\\@"a b" \\@.env'], ['、@~/x。@~/x？@~/x！@~/x', '、\\@~/x。\\@~/x？\\@~/x！\\@~/x'],
  ['@@~/x', '\\@@~/x'], ['a$0@~/x', 'a$0\\@~/x'], ['$ARGUMENTS[1]@~/x', '$ARGUMENTS[1]\\@~/x'], ['@$0', '\\@$0'],
  ['é@x', 'é\\@x'], ['npm i @types/node@20 @docs/guide.md', 'npm i \\@types/node@20 \\@docs/guide.md'],
  ['kim@acme.example, "@~/x", (@docs/guide.md), `@types/node`, \'@acme/ui\', one @ or @'],
  ['\\@~/x and \\!`x`'],
  // a `!` after a sign that isn't ASCII, or after too few back quotes; a place by any name that an argument may have,
  // and where one ends
  ['é!`x`', 'é\\!`x`'], ['``!\nls\n``'], ['$gro\u0308ße_-1@x ${a.b:-c}@x', '$gro\u0308ße_-1\\@x ${a.b:-c}\\@x'],
  ['$a[]@x $a[1][2]@x ${a b}@x $@x'],
]) assert.strictEqual(plainWords(was), now, was);

// A skill has no place left for what is typed: a backslash before its `$` makes a place plain words, which Claude Code
// takes away again, but none where another one stands before it (tried)
for (const [was, now = was] of [
  ['See $0/../x and $12.', 'See \\$0/../x and \\$12.'], ['$ARGUMENTS $ARGUMENTS[0] $ARGUMENTSx', '\\$ARGUMENTS \\$ARGUMENTS[0] \\$ARGUMENTSx'],
  ["awk '{print $1}' $$2", "awk '{print \\$1}' $\\$2"], ['\\\\$0 \\\\\\$ARGUMENTS', '\\\\ \\$0 \\\\\\ \\$ARGUMENTS'],
  ['\\$0 and \\$ARGUMENTS'], ['$HOME ${0} $a $arguments $ARGUMENT $ 0 $'],
]) assert.strictEqual(noPlaces(was), now, was);
assert(copy('See $0/../x, $ARGUMENTS and \\\\$1.').text.endsWith('\n\nSee \\$0/../x, \\$ARGUMENTS and \\\\ \\$1.'));
assert(copy('t', { repo: '/git/w$1' }).text.includes('the repository at /git/w\\$1. '), 'nor in our line');
assert(copy('---\narguments: [issue]\n---\nSee $issue/../x.').text
  .endsWith(`---\n\n${SKILL_LINE} Its arguments, if any, are at the end, in this order: $issue.\n\nSee $issue/../x.`), 'and none by a name');
assert(copy('---\narguments: a b\n---\nt', { kind: 'command', file: '/git/widgets/.claude/commands/ship.md' }).text
  .includes(`${COMMAND_LINE} Its arguments, if any, are at the end, in this order: $a, $b.\n`));
assert(copy('---\narguments: []\n---\nt').text.endsWith(`---\n\n${SKILL_LINE}\n\nt`));

// Claude Code's own steps, as its program (2.1.321) has them. What was typed goes into its places, or behind the text
// where that has none: of it Claude Code holds apart each `!` and back quote, but no `@`. Then it runs the commands in
// the text, and reads the files that it names.
const behind = (typed) => `\n\nARGUMENTS: ${typed}`;
function filled(text, typed, names = []) {
  const put = (v = '') => '\uFFFE' + v.replace(/`!/g, '` !').replace(/!`/g, '! `').replace(/(^|\s)!/gm, '$1\\!').replaceAll('$', '\uFFFF') + '\uFFFE';
  const places = names.map((name, i) => ({ name, i })).sort((a, b) => b.name.length - a.name.length);
  let now = text.replace(new RegExp(`(?<!\\\\)\\\\\\$(?=${['\\d', 'ARGUMENTS', ...places.map((p) => `${p.name}(?![\\[\\w])`)].join('|')})`, 'g'), '\uFFFF');
  const had = now, all = typed.join(' ');
  for (const { name, i } of places) now = now.replace(new RegExp(`\\$${name}(?![\\[\\w])`, 'g'), () => put(typed[i]));
  now = now.replace(/\$ARGUMENTS\[(\d+)\]/g, (place, n) => (typed[n] === undefined ? '\uFFFF' + place.slice(1) : put(typed[n])))
    .replace(/\$(\d+)(?!\w)/g, (place, n) => (typed[n] === undefined ? place : put(typed[n])))
    .replaceAll('$ARGUMENTS', () => put(all));
  if (now === had && all) now += behind(put(all));
  return now.replaceAll('\uFFFF', '$').replaceAll('\uFFFE', '');
}
function runs(text) {
  const spans = text.replace(/`[^`\n]+`/g, (span, at) => (at && '!`'.includes(text[at - 1]) ? span : '`' + ' '.repeat(span.length - 2) + '`'));
  return [...text.matchAll(/```!\s*\n?([\s\S]*?)\n?```/g), ...spans.matchAll(/(?<=^|\s)!`([^`]+)`/gm)].map((m) => m[1]);
}
function reads(text) {
  const names = [...text.matchAll(/(?:^|[\s。、？！])@"([^"]+)"/g)].map((m) => m[1]);
  for (const [word] of text.matchAll(/\S+/g)) {
    let at = word.indexOf('@');
    while (at > 0 && !'。、？！'.includes(word[at - 1])) at = word.indexOf('@', at + 1);
    const name = at < 0 ? '' : word.slice(at + 1).replace(/\W+$/, '');
    if (name && name[0] !== '"') names.push(name);
  }
  return names;
}
assert.deepStrictEqual(runs(filled('a !$0`x` !`b` ```!\nc``` $1', ['', 'z'])), ['c', 'x', 'b'], 'it finds what there is');
assert.deepStrictEqual(runs(filled('!$0 $n!`x` \\$0!`y` $1', ['`a`', '!`z`'], ['n'])), ['a'], 'and only that');
assert.deepStrictEqual(reads(filled('a$0@~/x、@y/z, @"b c" x@y $1', ['q ', '@w.'])), ['b c', '~/x、@y/z', 'w']);
assert.deepStrictEqual(reads(filled('See $0/../x, $1 and ~/y".', ['@a', '@"b'])), ['b and ~/y', 'a/../x']);
assert.strictEqual(filled('a \\$0', ['x', 'y']), 'a $0\n\nARGUMENTS: x y');

// Whatever is put in: random texts, in which the signs that matter come more often than others. By a seeded mulberry32;
// one with a product past 2^53 soon repeats itself.
let seed = 253;
const random = (n) => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % n;
};
const one = (list) => list[random(list.length)];
const OFTEN = ['`', '`', '!', '!', '@', ' '];
const PIECES = ['`', '``', '!', '$0', '${x}', '$ARGUMENTS[1]', '$n', '@', '~/', '/', '..', 'a', '(', '"', '、', 'é', '\\', ' ', '\n', ...OFTEN, ...OFTEN];
const TYPED = ['', 'a ', '~/x', '`', '``', '```', '!`pwd`', '!', '!`ls', '@', '@a/b.md', 'see @a', '@"a b"', '@"a'];
const would = { run: 0, read: 0 };       // how many do something as they were
for (let i = 0; i < 20000; i++) {
  const was = Array.from({ length: 1 + random(14) }, () => one(PIECES)).join(''), now = plainWords(was);
  const typed = [one(TYPED), one(TYPED), one(TYPED)], say = JSON.stringify([was, now, typed]);
  assert.deepStrictEqual([runs(now), reads(now)], [[], []], say);
  // typed behind a skill's name it comes last, whatever it is, and what it names there is all that comes in
  const plain = noPlaces(now), whole = filled(plain, typed), last = filled('', typed);
  assert.strictEqual(whole, filled(plain, []) + last, say);
  assert.deepStrictEqual([runs(whole), reads(whole)], [[], reads(last)], say);
  assert.strictEqual(noPlaces(plain), plain, `a second time changes nothing: ${say}`);
  const before = [was, filled(was, typed, ['n'])];
  if (before.some((text) => runs(text).length)) would.run++;
  if (before.some((text) => reads(text).length)) would.read++;
  // without each backslash that was put in before a sign it is the text itself
  const back = [...now].reduce((had, sign, at) => (sign === '\\' && '!@'.includes(now[at + 1]) && was[had.length] !== '\\' ? had : had + sign), '');
  assert.strictEqual(back, was, say);
  assert.strictEqual(plainWords(now), now, `a second time changes nothing: ${say}`);
}
assert(would.run > 400 && would.read > 1000, `too few: ${JSON.stringify(would)}`);

// ---- a sub-agent

const agent = (...top) => agentCopy(['---', ...top, '---', 'Look.'].join('\n'),
  { repo: '/git/widgets', file: '/git/widgets/.claude/agents/reviewer.md', called: 'reviewer' });
assert.deepStrictEqual(agent('description: Reviews.', 'tools: Read, Bash(git diff:*, git log:*)', 'model: haiku',
  'maxTurns: 5', 'permissionMode: acceptEdits', 'hooks:', '  Stop: x', 'mcpServers: [x]'), {
  name: 'reviewer', left: ['permissionMode', 'hooks', 'mcpServers'],
  definition: { description: 'Reviews.', prompt: AGENT_LINE + '\n\nLook.',
    tools: ['Read', 'Bash(git diff:*, git log:*)'], model: 'haiku', maxTurns: 5 } });
assert.deepStrictEqual(agent('description: d', 'tools: []').definition.tools, [], 'none stays none');
assert(!('tools' in agent('description: d').definition));
assert.deepStrictEqual(agent('description: d', 'tools:', '  Read: true'), { why: "its tools can't be read" });
assert.deepStrictEqual(agent('description: d', 'maxTurns: many'), { why: 'its maxTurns is not a number' });
assert.deepStrictEqual(agent('name: x'), { why: 'it has no description' });
for (const name of ['-x', 'server:reviewer', 'x'.repeat(257)]) {
  assert.deepStrictEqual(agent('description: d', `name: ${name}`), { why: "Claude Code doesn't take its name" });
}
assert.strictEqual(agent('description: d', 'name: server\uFF1Areviewer').why, "Claude Code doesn't take its name", 'to it this is a colon too');
assert.strictEqual(agent('description: d', `name: ${'x'.repeat(256)}`).name.length, 256);
assert.deepStrictEqual(agentCopy('---\ndescription: d\n---', { ...AT, called: '-x' }), { why: "Claude Code doesn't take its name" }, 'its file has it');

// One wrong value costs that sub-agent in Claude Code 2.1.351, and all of them in 2.1.321, without a word: none has one
for (const none of ['model:', 'model: ""', 'model: " "', 'effort: ""'])
  assert.deepStrictEqual(agent('description: d', none).definition, { description: 'd', prompt: AGENT_LINE + '\n\nLook.' }, none);
for (const n of ['0', '1.5']) assert.deepStrictEqual(agent('description: d', `maxTurns: ${n}`), { why: 'its maxTurns is not a number' }, n);
assert.deepStrictEqual(agent('name: "Kim\'s"', 'description: d', 'disallowedTools: [Write]', 'effort: xHigh'),
  { name: "Kim's", left: [], definition: { description: 'd', prompt: AGENT_LINE + '\n\nLook.', disallowedTools: ['Write'], effort: 'xhigh' } });
assert.deepStrictEqual(['low', 'medium', 'high', 'max', '32'].map((e) => agent('description: d', 'effort: ' + e).definition.effort), ['low', 'medium', 'high', 'max', 32]);
for (const effort of ['very', '-1', '1.5', '99999999999999999999'])
  assert.deepStrictEqual(agent('description: d', 'effort: ' + effort), { why: 'its effort is not one that Claude Code has' }, effort);
const told = agentCopy('---\ndescription: d\n---\n\n\nRun !`pwd` in $CLAUDE_PROJECT_DIR, see @~/x, ${CLAUDE_SKILL_DIR} and @docs/guide.md.',
  { ...AT, file: '/git/widgets/.claude/agents/reviewer.md', called: 'reviewer' });
assert.strictEqual(told.definition.prompt, AGENT_LINE + '\n\nRun \\!`pwd` in /git/widgets, see \\@~/x, /git/widgets/.claude/agents and \\@docs/guide.md.');
const long = (n) => agent('description: d', '---', 'a'.repeat(MAX_BYTES - AGENT_LINE.length - 2 - '\n---\nLook.'.length + n));
assert.strictEqual(long(0).definition.prompt.length, MAX_BYTES);
assert.deepStrictEqual(long(1), LARGE, 'nor has a sub-agent more');
assert.deepStrictEqual(agentCopy('---\ndescription: d', { ...AT, called: 'x' }), { why: 'its top has no end' });
assert.strictEqual(agentCopy('---\ndescription: d\n---', { ...AT, called: 'x', file: '/git/widgets/.claude/agents/a @b.md' }).why, named('x @y').why);

// ---- how much of a description Claude is told, and of what says when a skill is used

// Of a skill Claude Code tells 1,536 characters, the last of them `…` where there are more; of a sub-agent all that it
// is given. So that is cut here, and so is what a skill's row keeps. A sign of two halves, as an emoji is, isn't cut in
// the middle: with half of one in it no message could be sent
for (const [more, want = more] of [['x'.repeat(1534)], ['x'.repeat(1535), 'x'.repeat(1533) + '…'], ['x'.repeat(400000), 'x'.repeat(1533) + '…'],
  ['x'.repeat(1532) + '\u{1F600}'], ['x'.repeat(1532) + '\u{1F600}x', 'x'.repeat(1532) + '\uFFFD…'], ['x'.repeat(1531) + '\u{1F600}xx', 'x'.repeat(1531) + '\u{1F600}…']]) {
  const [said, when] = ['D.', 'W.'].map((first) => first + more), size = `${said.length} characters`;
  assert.strictEqual(agent(`description: ${said}`).definition.description, 'D.' + want, size);
  const { text, ...row } = copy(`---\ndescription: ${said}\nwhen_to_use: ${when}\n---\nt`);
  assert.deepStrictEqual(row, { short: '', description: 'D.' + want, when: 'W.' + want, typed: false, left: [] }, size);
  assert.strictEqual(text, `---\ndescription: "${said}"\nwhen_to_use: "${when}"\n---\n\n${SKILL_LINE}\n\nt`, "its copy has all of it: that is Claude Code's to cut");
}
{
  // in V8 a part of a text keeps the whole text in the memory: what 20 rows keep holds on to none of their files, each
  // of 900,000 characters here
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc'), used = () => { gc(); return process.memoryUsage().heapUsed; }, rows = [], before = used();
  for (let i = 0; i < 20; i++) {
    const { text, ...row } = copy(Buffer.from(`---\nname: another name ${i}\ndescription: Reviews a change.\nwhen_to_use: ${'w'.repeat(2000)}\nallowed-tools: Bash\n---\n${'y'.repeat(900000)}`).toString());
    rows.push(row);
  }
  const grew = used() - before;
  assert(grew < 5e6, `20 rows keep ${grew} bytes`);
  assert.deepStrictEqual(rows[19], { short: 'another name 19', description: 'Reviews a change.', when: 'w'.repeat(1535) + '…', typed: false, left: ['allowed-tools'] });
}

// ---- how much the two folders' names add to a sub-agent, and how much of names a row keeps

// 10,000 characters of a sub-agent, as a start gives it whole: here 100 times a folder of 100, and 73 times one of 137,
// which is one more. The same text as a skill is taken: its copy waits on the disk
for (const place of ['${CLAUDE_SKILL_DIR}', '$CLAUDE_SKILL_DIR', '${CLAUDE_PROJECT_DIR}', '$CLAUDE_PROJECT_DIR']) {
  const made = (copyOf, times, length) => {
    const dir = '/'.padEnd(length, 'w'), at = place.includes('SKILL') ? { file: `${dir}/SKILL.md` } : { repo: dir };
    const { why, text, definition } = copyOf(`---\ndescription: d\n---\n${place.repeat(times)}`, { ...AT, called: 'x', ...at });
    return why ?? (text ?? definition.prompt).endsWith(`\n\n${dir.repeat(times)}`);
  };
  const cases = (copyOf) => [[100, 100], [73, 137], [30000, 20000]].map((many) => made(copyOf, ...many));
  assert.deepStrictEqual(cases(agentCopy), [true, ...Array(2).fill("the folders' names in it come to more than 10,000 characters")], place);
  assert.deepStrictEqual(cases(skillCopy), [true, true, LARGE.why], place);
}
// a row keeps as much of a name as of a description, and 20 names of what is left out; the copy has the name whole
for (const [n, want] of [[1536, 'n'.repeat(1536)], [1537, 'n'.repeat(1535) + '…']]) {
  const { short, text } = copy(`---\nname: ${'n'.repeat(n)}\ndescription: d\n---\nt`);
  assert.strictEqual(short, want);
  assert.strictEqual(text, `---\nname: "${'n'.repeat(n)}"\ndescription: "d"\n---\n\n${SKILL_LINE}\n\nt`);
  const keys = ['n'.repeat(n), ...Array.from({ length: 20 }, (_, i) => `x-${i}`)], top = ['description: d', ...keys.map((key) => `${key}: 1`)];
  for (const { left } of [copy(['---', ...top, '---', 't'].join('\n')), agent(...top)]) assert.deepStrictEqual(left, [want, ...keys.slice(1, 20)]);
}

// nothing is typed behind a sub-agent's name, so its words keep their places
assert(agentCopy('---\ndescription: d\n---\nSee $0 and $ARGUMENTS.', { repo: '/git/w', file: '/git/w/a.md', called: 'a' }).definition.prompt.endsWith('See $0 and $ARGUMENTS.'));

// ---- a file of 1 MB: a step that cost the square of its length would take from many minutes to hours here
const big = (piece) => piece.repeat(Math.ceil(MAX_BYTES / piece.length));
for (const piece of ['\\', '$', '$0', '\\\\$0']) noPlaces(big(piece) + '$0');
for (const [first, piece] of [['$', 'a'], ['${', 'a'], ['$a[', '1'], ['$0', '`'], ['', '${a'], ['', '$0@a'], ['', '`$0!'], ['', '@@'], ['', ' ']])
  plainWords(first + big(piece) + '!@b');
for (const [first, piece, last] of [['"', '\\\\', ''], ['"', 'a\n  ', '"'], ["'", "''", "'"], ['', ' #', ''], ['', ' ', 'a'], ['>\n', '  a\n\n', ''], ['\n', '  - a\n', ''], ['\n', ' ', '- a'],
  ['\n  -', ' ', 'a\u2028b'], ['[', 'a,', ']'], ['[', '\n', ']'], ['[', '\n  "a",', '\n]'], ['[', '[', ''], ['', '(', ''], ['', '()', '']])
  readTop(`---\ntools: ${first}${big(piece)}${last}\n---\n`, AGENT);
for (const [first, piece] of [['', '\n  a: b'], ['a', '\n  b'], ['', 'tools '], ['', 'tools'], ['', '\ntools'], ['tools', ' '], ['tools', '\' "'],
  ['a\n-', 'tools '], ['a\n', 'toolsé '], ['a\n', 'a-']])
  readTop(`---\nx: ${first}${big(piece)}\n---\n`, AGENT);
for (const text of [big('\n'), big('#'), '---\n' + big('a:\n'), '---\n' + big('-') + '\n---', '---\n' + big(' ') + 'a: b\n---\n']) copy(text);

console.log('REPOCOPIES OK');
process.exitCode = 0;
