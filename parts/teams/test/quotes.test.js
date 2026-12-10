'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { quoteOf, quoteAttachment, quoteBody, timeOfId, QUOTE_PREVIEW_CHARS } = require('../src/quotes');

const NOW = Date.parse('2026-12-01T12:00:00Z');
const ref = (id, content) => ({ id, contentType: 'messageReference', content: JSON.stringify(content) });
const JORDAN = { application: null, device: null, user: { userIdentityType: 'aadUser', tenantId: 'tid', id: 'u-j', displayName: 'Jordan Lee' } };

test('a quote in Teams\' form: sender, time from its id, text', () => {
  const m = { id: '1794954742774', body: { content: '<attachment id="1794953943369"></attachment><p>@Jordan I\'m out</p>' },
    attachments: [ref('1794953943369', { messageId: '1794953943369', messagePreview: 'are you all ok to have a meeting?', messageSender: JORDAN })] };
  assert.deepStrictEqual(quoteOf(m, NOW), { id: '1794953943369', from: 'Jordan Lee', time: new Date(1794953943369).toISOString(), text: 'are you all ok to have a meeting?', fromId: 'u-j' });
});

test('no quote: no tag, no matching attachment, a file, or content that is not JSON', () => {
  const tagged = (attachments) => ({ id: '1', body: { content: '<attachment id="9"></attachment>hi' }, attachments });
  assert.strictEqual(quoteOf({ id: '1', body: { content: '<p>hi</p>' } }, NOW), null);
  assert.strictEqual(quoteOf(tagged([ref('8', {})]), NOW), null);
  assert.strictEqual(quoteOf(tagged([{ id: '9', contentType: 'reference', contentUrl: 'https://example.com/f' }]), NOW), null);
  assert.strictEqual(quoteOf(tagged([{ id: '9', contentType: 'messageReference', content: 'not json' }]), NOW), null);
});

test('an app\'s message quoted; an id that is not a plausible time gives no time', () => {
  const m = { id: '1', body: { content: '<attachment id="abc"></attachment>x' },
    attachments: [ref('abc', { messageId: 'abc', messagePreview: 'build passed', messageSender: { application: { id: 'a', displayName: 'Build Bot' }, device: null, user: null } })] };
  assert.deepStrictEqual(quoteOf(m, NOW), { id: 'abc', from: 'Build Bot', time: null, text: 'build passed' });
  assert.strictEqual(timeOfId('1794953943369', NOW), new Date(1794953943369).toISOString());
  for (const id of ['abc', '12', '1400000000000', String(NOW + 2 * 86400000)]) assert.strictEqual(timeOfId(id, NOW), null, id);
});

test('building a quote of chirp\'s copy: Teams\' form, the preview plain, on one line and cut', () => {
  const quoted = { id: '1794953943369', body: { contentType: 'html', content: '<attachment id="1"></attachment><p>are you <b>all</b> ok?<br>' + 'x'.repeat(200) + '</p>' },
    from: { user: { id: 'u-j', displayName: 'Jordan Lee', userIdentityType: 'aadUser', tenantId: 'their-tid' } } };
  const a = quoteAttachment(quoted, 'my-tid');
  const c = JSON.parse(a.content);
  assert.deepStrictEqual([a.id, a.contentType, c.messageId], ['1794953943369', 'messageReference', '1794953943369']);
  assert.deepStrictEqual(c.messageSender, { application: null, device: null, user: { userIdentityType: 'aadUser', tenantId: 'their-tid', id: 'u-j', displayName: 'Jordan Lee' } });
  assert.strictEqual(QUOTE_PREVIEW_CHARS, 120);
  assert.strictEqual(c.messagePreview, ('are you all ok? ' + 'x'.repeat(200)).slice(0, 120), 'plain, one line, without its own quote');
  const plain = (q) => JSON.parse(quoteAttachment(q, 'my-tid').content).messageSender;
  assert.strictEqual(plain({ id: '5', body: { content: 'hi' }, from: { user: { id: 'u', displayName: 'Ben' } } }).user.tenantId, 'my-tid', 'Sean\'s tenant when Graph gives none');
  const app = plain({ id: '6', body: { content: 'ok' }, from: { application: { id: 'a', displayName: 'Build Bot', applicationIdentityType: 'bot' } } });
  assert.deepStrictEqual([app.user, app.application.displayName], [null, 'Build Bot']);
  assert.strictEqual(quoteBody('1794953943369', 'a &lt; b'), '<attachment id="1794953943369"></attachment><p>a &lt; b</p>');
});
