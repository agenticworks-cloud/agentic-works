'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { keepShown } = require('../src/deletions');

const m = (id, o) => Object.assign({ id, messageType: 'message', createdDateTime: '2026-11-18T09:00:00Z', from: { user: { id: 'b', displayName: 'Ben Carter' } }, body: { content: 'x' } }, o);
const gone = (id, o) => m(id, Object.assign({ deletedDateTime: '2026-11-18T10:00:00Z', from: null, body: { content: '' } }, o));
const SEAN = { user: { id: 'me', displayName: 'Sean Ahn' } };

test('a deleted message shows when it kept its sender; one that kept nothing stays hidden', () => {
  assert.strictEqual(keepShown(gone('1', { from: SEAN })).id, '1');
  assert.strictEqual(keepShown(gone('2')), null);
  assert.strictEqual(keepShown(m('3', { messageType: 'systemEventMessage' })), null, 'system events stay out');
  assert.strictEqual(keepShown(gone('4', { from: { application: { id: 'a', displayName: 'Build Bot' } } })).id, '4', 'an app counts as a sender');
});

test('a sender-less deleted post shows while a reply is not deleted; replies follow the same rule, oldest first', () => {
  const post = gone('p', { replies: [m('r3', { createdDateTime: '2026-11-18T09:30:00Z' }), gone('r2'), gone('r1', { from: SEAN, createdDateTime: '2026-11-18T09:10:00Z' })] });
  assert.deepStrictEqual(keepShown(post).replies.map((r) => r.id), ['r1', 'r3']);
  assert.strictEqual(keepShown(gone('q', { replies: [gone('r9')] })), null, 'no sender and every reply gone: hidden');
});

test('a message the tab holds stays, with the sender it had', () => {
  const held = m('1');
  assert.deepStrictEqual([keepShown(gone('1'), held).deletedDateTime, keepShown(gone('1'), held).from], ['2026-11-18T10:00:00Z', held.from]);
  const post = m('p', { replies: [m('r1')] });
  assert.deepStrictEqual(keepShown(m('p', { replies: [gone('r1')] }), post).replies[0].from, post.replies[0].from, 'a held reply too');
});
