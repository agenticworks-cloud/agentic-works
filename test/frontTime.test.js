'use strict';
// The time line helper (parts/*/src/frontTime.js, the same bytes in the Teams, Jira and Repos parts).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { timeLine, timeLineOf, withTime } = require('../parts/teams/src/frontTime');
const L = '# Brought to the front: 2026-12-02T22:03:05Z';

test('timeLine is the prefix and the UTC time to the second', () => {
  assert.strictEqual(timeLine(Date.UTC(2026, 11, 2, 22, 3, 5, 123)), L);
  assert.strictEqual(timeLine(new Date(Date.UTC(2026, 11, 2, 22, 3, 5))), L);
});

test('withTime puts the line after the last leading # line', () => {
  assert.strictEqual(withTime('# A\n# B\n\nbody\n', L), `# A\n# B\n${L}\n\nbody\n`);
  assert.strictEqual(withTime('body\n', L), `${L}\nbody\n`);
});

test('withTime replaces a line already there, or takes it out', () => {
  const M = '# Brought to the front: 2026-12-03T01:00:00Z';
  assert.strictEqual(withTime(`# A\n${M}\n\nbody\n`, L), `# A\n${L}\n\nbody\n`);
  assert.strictEqual(withTime(`# A\n${M}\n# B\n\nbody\n`, null), '# A\n# B\n\nbody\n');
  assert.strictEqual(withTime('# A\n\nbody\n', null), '# A\n\nbody\n');
});

test('a time line below the header is not the text\'s own', () => {
  const text = `# A\n\nbody\n${L}\nmore\n`;
  assert.strictEqual(timeLineOf(text), null);
  assert.strictEqual(withTime(text, null), text);
  assert.strictEqual(timeLineOf(`# A\n${L}\n\nbody\n`), L);
  assert.strictEqual(timeLineOf('# A\n\nbody\n'), null);
});

test('the four copies are byte for byte the same', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'parts', p, 'src', 'frontTime.js'));
  assert.ok(read('teams').equals(read('jira')), 'jira');
  assert.ok(read('teams').equals(read('repos')), 'repos');
  assert.ok(read('teams').equals(read('email')), 'email');
});
