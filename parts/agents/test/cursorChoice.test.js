'use strict';
// Which of the repos' skills for Cursor chats get (note 253, src/cursorChoice.js): each judged beside all the others,
// as a name is given only once. No disk. repoHost.test.js has it at work.
// a run that stops before it prints 'CURSORCHOICE OK' fails
process.exitCode = 1;
const assert = require('assert');
const { judgeCursors } = require('../src/cursorChoice');

const item = (name, kind = 'skill') => ({ kind, name, short: '', why: '' });
const forCursor = (name) => ({ name, short: '', why: '', only: false, mentions: false, sum: '' });
const clone = (at, items = [], cursors = []) => ({ path: at, real: at, origin: '', items, cursors });
const judge = (clones, more) => judgeCursors({ clones, givers: clones, own: null, here: { path: '/works', main: null, origin: '' },
  yours: new Set(), answers: { get: () => null }, queue: { saying: () => '', why: () => '' }, ...more });
const rows = (items) => items.map(({ name, state, why }) => [name, state, why]);
const IN = ['review', 'in', ''];

// of a name that two repos have, the first is told
{
  const clones = [clone('/git/server', [item('review')]), clone('/git/tools', [item('review', 'command')]),
    clone('/git/widgets', [], [forCursor('review')])];
  assert.deepStrictEqual(rows(judge(clones).of.get('/git/widgets')), [['review', 'out', '/git/server has one of that name.']]);
  // and where the first is the repo that the chat works in, which doesn't count for its own skills, the next one
  const own = { items: [], cursors: [forCursor('review')] };
  assert.deepStrictEqual(rows(judge(clones, { own, here: { path: '/git/server', main: null, origin: '' } }).own),
    [['review', 'out', '/git/tools has one of that name.']]);
}
// a sub-agent's name is no skill's
{
  const clones = [clone('/git/server', [item('review', 'agent')]), clone('/git/widgets', [], [forCursor('review')])];
  assert.deepStrictEqual(rows(judge(clones).of.get('/git/widgets')), [IN]);
}
// its own skill of that name comes before its own command: the same skill has no second row
{
  const clones = [clone('/git/widgets', [item('review'), item('review', 'command')], [forCursor('review')])];
  assert.deepStrictEqual(judge(clones).of.get('/git/widgets'), []);
}

process.exitCode = 0;
console.log('CURSORCHOICE OK');
