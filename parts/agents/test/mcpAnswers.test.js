'use strict';
// The texts of an MCP answer, the notice, and the withheld and refused answers (src/mcpAnswers.js, note 722).
// a run that stops before it prints 'mcpAnswers tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const { textsOf, namesOf, answerNotice, withheldAnswer, refusedCall, WITHHELD, NOTICE_URI } = require('../src/mcpAnswers');

// tools/call: content texts, resource texts, the structured strings, then every other string of the result, in walk
// order, each under its nearest key; an image's data and a resource's blob are payloads, not read
{
  const msg = {
    jsonrpc: '2.0', id: 1,
    result: {
      content: [
        { type: 'text', text: 'a' },
        { type: 'image', data: 'img', mimeType: 'image/png' },
        { type: 'resource', resource: { uri: 'u', text: 'b' } },
        { type: 'resource', resource: { uri: 'v', blob: 'zz' } },
      ],
      structuredContent: { messages: [{ id: 'i1', body: 'c' }], n: 3 },
    },
  };
  const before = JSON.stringify(msg);
  const t = textsOf('tools/call', msg);
  assert.deepStrictEqual(t.texts, ['a', 'b', 'i1', 'c', 'text', 'image', 'image/png', 'resource', 'u', 'resource', 'v']);
  assert.deepStrictEqual(t.fields, [null, null, 'id', 'body', 'type', 'type', 'mimeType', 'type', 'uri', 'type', 'uri']);
  const rest = ['text', 'image', 'image/png', 'resource', 'u', 'resource', 'v'];
  const out = t.put(['A', 'B', 'I1', 'C', ...rest], 'N');
  assert.deepStrictEqual(out.result.content, [
    { type: 'text', text: 'N' },
    { type: 'text', text: 'A' },
    { type: 'image', data: 'img', mimeType: 'image/png' },
    { type: 'resource', resource: { uri: 'u', text: 'B' } },
    { type: 'resource', resource: { uri: 'v', blob: 'zz' } },
  ]);
  assert.deepStrictEqual(out.result.structuredContent, { messages: [{ id: 'I1', body: 'C' }], n: 3 });
  assert.strictEqual(JSON.stringify(msg), before, 'msg is not changed');
  const bare = t.put(['A', 'B', 'I1', 'C', ...rest], null);
  assert.strictEqual(bare.result.content.length, 4);
  assert.strictEqual(bare.result.content[0].text, 'A');
}

// tools/call: an array's strings take the array's key; content that is no array becomes the notice alone
{
  const t = textsOf('tools/call', { id: 1, result: { structuredContent: { tags: ['x', 'y'], o: { k: 'z' }, n: null, b: true } } });
  assert.deepStrictEqual(t.texts, ['x', 'y', 'z']);
  assert.deepStrictEqual(t.fields, ['tags', 'tags', 'k']);
  assert.deepStrictEqual(t.put(['X', 'Y', 'Z'], 'N').result.content, [{ type: 'text', text: 'N' }]);
}

// resources/read
{
  const msg = { jsonrpc: '2.0', id: 2, result: { contents: [{ uri: 'u', text: 'a' }, { uri: 'v', blob: 'b' }] } };
  const t = textsOf('resources/read', msg);
  assert.deepStrictEqual(t.texts, ['a', 'u', 'v']);
  assert.deepStrictEqual(t.fields, [null, 'uri', 'uri']);
  const out = t.put(['A', 'u', 'v'], 'N');
  assert.deepStrictEqual(out.result.contents, [
    { uri: NOTICE_URI, mimeType: 'text/plain', text: 'N' },
    { uri: 'u', text: 'A' },
    { uri: 'v', blob: 'b' },
  ]);
  assert.strictEqual(msg.result.contents[0].text, 'a');
}

// prompts/get: a message's content is one block, or (from a server that sends it) an array of them
{
  const msg = {
    jsonrpc: '2.0', id: 3,
    result: {
      messages: [
        { role: 'user', content: { type: 'text', text: 'a' } },
        { role: 'assistant', content: { type: 'resource', resource: { uri: 'u', text: 'b' } } },
        { role: 'user', content: [{ type: 'text', text: 'c' }, { type: 'image', data: 'i' }] },
      ],
    },
  };
  const t = textsOf('prompts/get', msg);
  assert.deepStrictEqual(t.texts, ['a', 'b', 'c', 'user', 'text', 'assistant', 'resource', 'u', 'user', 'text', 'image']);
  assert.deepStrictEqual(t.fields, [null, null, null, 'role', 'type', 'role', 'type', 'uri', 'role', 'type', 'type']);
  const rest = ['user', 'text', 'assistant', 'resource', 'u', 'user', 'text', 'image'];
  const out = t.put(['A', 'B', 'C', ...rest], 'N');
  assert.deepStrictEqual(out.result.messages[0], { role: 'user', content: { type: 'text', text: 'N' } });
  assert.deepStrictEqual(out.result.messages[1].content, { type: 'text', text: 'A' });
  assert.deepStrictEqual(out.result.messages[2].content.resource, { uri: 'u', text: 'B' });
  assert.deepStrictEqual(out.result.messages[3].content, [{ type: 'text', text: 'C' }, { type: 'image', data: 'i' }]);
  assert.strictEqual(t.put(['A', 'B', 'C', ...rest], null).result.messages.length, 3);
}

// errors, for any method
for (const method of ['tools/call', 'resources/read', 'prompts/get', 'tools/list', null]) {
  const msg = { jsonrpc: '2.0', id: 4, error: { code: -1, message: 'm' } };
  const t = textsOf(method, msg);
  assert.deepStrictEqual(t.texts, ['m']);
  assert.deepStrictEqual(t.fields, [null]);
  const out = t.put(['M'], 'N');
  assert.deepStrictEqual(out, { jsonrpc: '2.0', id: 4, error: { code: -1, message: 'M' } });
  assert.strictEqual(msg.error.message, 'm');
}
// both a result and an error: the result's texts first, then the error's message, then the other strings
{
  const t = textsOf('tools/call', { id: 5, result: { content: [{ type: 'text', text: 'a' }] }, error: { code: 1, message: 'm' } });
  assert.deepStrictEqual(t.texts, ['a', 'm', 'text']);
  const out = t.put(['A', 'M', 'text'], 'N');
  assert.deepStrictEqual(out.result.content.map((b) => b.text), ['N', 'A']);
  assert.strictEqual(out.error.message, 'M');
}
// an error with no string message has no text
assert.deepStrictEqual(textsOf('tools/call', { id: 6, error: { code: 1 } }).texts, []);

// the pass list: an answer to one of these passes as it is, but for its error's strings, the message first
for (const method of ['initialize', 'ping', 'tools/list', 'prompts/list', 'completion/complete', 'logging/setLevel',
  'resources/subscribe', 'resources/unsubscribe']) {
  const t = textsOf(method, { id: 1, result: { tools: [{ name: 'n', description: 'd' }] }, error: { code: 1, data: { detail: 'x' }, message: 'm' } });
  assert.deepStrictEqual([t.texts, t.fields], [['m', 'x'], [null, 'detail']], method);
  assert.deepStrictEqual(textsOf(method, { id: 1, result: { serverInfo: { name: 's' } } }).texts, [], method);
}
// resources/list and resources/templates/list are off it (Ruling 34): Claude Code hands the model each resource
// listed, and its name and description can be a mail's subject or a page's name. Every string is read
for (const method of ['resources/list', 'resources/templates/list']) {
  const t = textsOf(method, { id: 1, result: { resources: [{ uri: 'mail://1', name: 'n', description: 'd', mimeType: 'text/plain' }] } });
  assert.deepStrictEqual([t.texts, t.fields], [['mail://1', 'n', 'd', 'text/plain'], ['uri', 'name', 'description', 'mimeType']], method);
}
// namesOf: every member name in the result and the error, breadth first, the answer's own members aside; a result
// nested 100,000 deep is walked without running out of stack
assert.deepStrictEqual(namesOf({ id: 1, x: { y: 1 }, result: { a: [{ b: 1 }, 'c', [{ d: { e: null } }]], f: 'g' }, error: { code: 1, data: { h: 2 } } }),
  ['a', 'f', 'code', 'data', 'h', 'b', 'd', 'e']);
assert.deepStrictEqual([namesOf({ id: 1, result: 'text' }), namesOf({ id: 1 }), namesOf(null), namesOf([{ a: 1 }])], [[], [], [], []]);
assert.deepStrictEqual(namesOf(JSON.parse('{"id":1,"result":{"a":' + '['.repeat(100000) + '{"b":0}' + ']'.repeat(100000) + '}}')), ['a', 'b']);
assert.deepStrictEqual(textsOf('tools/call', { id: 1 }).texts, [], 'neither result nor error');
{
  const msg = { id: 1, result: { tools: [] } };
  assert.deepStrictEqual(textsOf('tools/list', msg).put([], 'N'), msg);
}
// every other method, and an answer to nothing pending (null): every string of its result and its error, in walk
// order, each under its nearest key; no notice goes in
for (const method of ['x/custom', null]) {
  const msg = { id: 9, result: { content: [{ type: 'text', text: 'a' }], b: ['s'] }, error: { code: 1, message: 'm', data: 'e' } };
  const t = textsOf(method, msg);
  assert.deepStrictEqual([t.texts, t.fields], [['m', 'text', 'a', 's', 'e'], [null, 'type', 'text', 'b', 'data']], String(method));
  assert.deepStrictEqual(t.put(['M', 'text', 'A', 'S', 'E'], 'N'),
    { id: 9, result: { content: [{ type: 'text', text: 'A' }], b: ['S'] }, error: { code: 1, message: 'M', data: 'E' } }, String(method));
}
// a resource link's fields, its annotations and _meta, are read and put back in place
{
  const msg = { id: 8, result: { content: [{ type: 'resource_link', uri: 'mail://1', name: 'n', description: 'd', annotations: { audience: ['user'] }, _meta: { note: 'x' } }] } };
  const t = textsOf('tools/call', msg);
  assert.deepStrictEqual(t.texts, ['resource_link', 'mail://1', 'n', 'd', 'user', 'x']);
  assert.deepStrictEqual(t.fields, ['type', 'uri', 'name', 'description', 'audience', 'note']);
  assert.deepStrictEqual(t.put(['resource_link', 'mail://1', 'n', 'D', 'user', 'X'], 'N').result.content, [
    { type: 'text', text: 'N' },
    { type: 'resource_link', uri: 'mail://1', name: 'n', description: 'D', annotations: { audience: ['user'] }, _meta: { note: 'X' } },
  ]);
}
// an error's data is read, whatever its shape
{
  const t = textsOf('tools/call', { id: 12, error: { code: -32000, message: 'm', data: { detail: 'x', more: ['y'] } } });
  assert.deepStrictEqual([t.texts, t.fields], [['m', 'x', 'y'], [null, 'detail', 'more']]);
  assert.deepStrictEqual(t.put(['m', 'X', 'Y'], 'N'), { id: 12, error: { code: -32000, message: 'm', data: { detail: 'X', more: ['Y'] } } });
}
// a result that is a string is one text, put back in place; no notice can go in it
{
  const t = textsOf('tools/call', { id: 10, result: 'key' });
  assert.deepStrictEqual([t.texts, t.fields], [['key'], ['result']]);
  assert.deepStrictEqual(t.put(['KEY'], 'N'), { id: 10, result: 'KEY' });
}
// binary payloads in a result are not read: a string under blob, wherever it stands, and under data beside a type of
// image or audio; data beside any other type is read, and so is what isn't a string under data
{
  const t = textsOf('tools/call', { id: 11, result: { content: [
    { type: 'audio', data: 'aud', mimeType: 'audio/wav' },
    { type: 'text', text: 't', data: 'td' },
    { type: 'image', data: { alt: 'n' } },
  ], _meta: { blob: 'mb' } } });
  assert.deepStrictEqual(t.texts, ['t', 'audio', 'audio/wav', 'text', 'td', 'image', 'n']);
}
// an error has no binary payloads: every string of it is read, under blob and beside a type of image too
{
  const e = textsOf('tools/call', { id: 13, error: { code: 1, message: 'm', data: { type: 'image', data: 'img', blob: 'b' } } });
  assert.deepStrictEqual([e.texts, e.fields], [['m', 'image', 'img', 'b'], [null, 'type', 'data', 'blob']]);
  const f = textsOf(null, { id: 14, error: { code: 1, message: 'm', type: 'image', data: 'img' } });
  assert.deepStrictEqual([f.texts, f.fields], [['m', 'image', 'img'], [null, 'type', 'data']]);
  assert.deepStrictEqual(f.put(['m', 'image', 'IMG'], null), { id: 14, error: { code: 1, message: 'm', type: 'image', data: 'IMG' } });
}

// the notice
assert.strictEqual(answerNotice({ shim: "/g/it's/aw-secret" }), [
  'Values shown as [secret hidden: <rule>, handle <h>] were kept out of this answer by Agentic Works; the user can see them where they were sent.',
  'To use one, fetch it in the command itself: v="$(\'/g/it\'\\\'\'s/aw-secret\' <h>)" || exit 1, then put "$v" where the value goes. A script can be given "$v" but cannot fetch a value itself. The user is asked first.',
  'Do not read the item again through another tool to see a value.',
].join('\n'));
assert.strictEqual(answerNotice({ shim: null }), [
  'Values shown as [secret hidden: <rule>] were kept out of this answer by Agentic Works. No VS Code window could hold them, so they can\'t be used; with VS Code running, read the item again through this tool to get handles.',
  'Do not read the item again through another tool to see a value.',
].join('\n'));

// the withheld and refused answers
assert.strictEqual(WITHHELD, "Agentic Works withheld this answer: it couldn't be checked for secrets.");
assert.strictEqual(NOTICE_URI, 'agentic-works:notice');
assert.deepStrictEqual(withheldAnswer('tools/call', 7), {
  jsonrpc: '2.0', id: 7, result: { content: [{ type: 'text', text: WITHHELD }], isError: true },
});
assert.deepStrictEqual(withheldAnswer('resources/read', 7), { jsonrpc: '2.0', id: 7, error: { code: -32603, message: WITHHELD } });
assert.deepStrictEqual(withheldAnswer(null, 7), { jsonrpc: '2.0', id: 7, error: { code: -32603, message: WITHHELD } });
assert.deepStrictEqual(refusedCall(7, 'why'), {
  jsonrpc: '2.0', id: 7, result: { content: [{ type: 'text', text: 'why' }], isError: true },
});

console.log('mcpAnswers tests passed');
process.exitCode = 0;
