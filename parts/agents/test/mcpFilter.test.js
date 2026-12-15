'use strict';
// aw-mcp-filter's relay (src/mcpFilter.js, note 124): lines split from chunks; what passes between the client and the
// server as it is; answers hidden, in the server's order; a call that would write a placeholder refused; an answer that
// couldn't be checked withheld; batches; a cancelled call. Then windowHider, the relay's hide: the windows asked in
// turn, over fakes, else the filter hiding alone. The values and the placeholders are joined from pieces.
// a run that stops before it prints 'mcpFilter tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const path = require('path');
const { splitLines, createRelay, windowHider } = require('../src/mcpFilter');
const { withheldAnswer, refusedCall, answerNotice } = require('../src/mcpAnswers');
const { text } = require('../src/toolSecrets');
const { hideTexts } = require('../src/secretHide');
const { MAX_HIDE_CHARS } = require('../src/secretServer');

const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const S2 = j('Zq8vL2nW', 'r5Tx9KpB', '3mYc7HdF', 'j6Gs4QeA', '1uVo0XiN');   // random-looking, as an id's value is
const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const PHH = (n, h) => '[secret ' + 'hidden: ' + n + ', handle ' + h + ']';
const tick = () => new Promise((r) => setImmediate(r));
const deferred = () => { const d = {}; d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject })); return d; };

const rpc = (o) => JSON.stringify(Object.assign({ jsonrpc: '2.0' }, o));
const call = (id, name, args) => rpc({ id, method: 'tools/call', params: { name, arguments: args || {} } });
const said = (id, ...texts) => rpc({ id, result: { content: texts.map((t) => ({ type: 'text', text: t })) } });
const textsIn = (line) => JSON.parse(line).result.content.map((b) => b.text);
const sendPlaceholder = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call',
  params: { name: 'send-chat-message', arguments: { chatId: 'c1', content: 'see ' + PHH('AWS access key', 'abcdef') } } });

/** K hidden as [h], with the notice N when anything was. */
const hideK = async (texts) => {
  const out = texts.map((t) => t.split(K).join('[h]'));
  return { texts: out, notice: out.some((t, i) => t !== texts[i]) ? 'N' : null };
};

/** A relay named ms365 whose two sides, hide and log keep what they are given; `hide` is hideK unless one is given. */
function rig({ hide = hideK, toClient } = {}) {
  const r = { server: [], client: [], logs: [], hides: [] };
  r.relay = createRelay({
    name: 'ms365',
    toServer: (t) => { r.server.push(t); },
    toClient: (t) => { r.client.push(t); return toClient ? toClient(t) : undefined; },
    hide: (texts, opts) => { r.hides.push({ texts, opts }); return hide(texts, opts); },
    log: (l) => { r.logs.push(l); },
  });
  return r;
}

(async () => {
  // ---- splitLines
  // a line split across chunks comes out whole, one \r before its \n dropped
  {
    const s = splitLines();
    assert.deepStrictEqual(s.push('{"a":'), []);
    assert.deepStrictEqual(s.push('1}\n{"b"'), ['{"a":1}']);
    assert.deepStrictEqual(s.push(':2}\r\n'), ['{"b":2}']);
    assert.strictEqual(s.end(), null, 'nothing left');
  }
  // several lines in one chunk; a \r and its \n in two chunks; only one \r dropped; the line left at the end
  {
    const s = splitLines();
    assert.deepStrictEqual(s.push('a\nb\r\nc\r'), ['a', 'b']);
    assert.deepStrictEqual(s.push('\nd\r\r\ne'), ['c', 'd\r']);
    assert.strictEqual(s.end(), 'e');
  }
  // a character split across chunks comes out whole; at the end, the part of one left is the decoder's replacement
  {
    const b = Buffer.from('{"t":"\u{1F511}"}\n'), at = b.indexOf(0xf0) + 2;
    const s = splitLines();
    assert.deepStrictEqual(s.push(b.subarray(0, at)), []);
    assert.deepStrictEqual(s.push(b.subarray(at)), ['{"t":"\u{1F511}"}']);
    const t = splitLines();
    assert.deepStrictEqual(t.push(Buffer.concat([Buffer.from('ab'), b.subarray(at - 2, at)])), []);
    assert.strictEqual(t.end(), 'ab�');
  }
  // a 2,000,000-character line in 64 KiB chunks comes out as one line; and quickly in 1 KiB chunks too, where a
  // splitter that looked through all it held at each chunk took over half a second
  {
    const big = '{"t":"' + 'x'.repeat(2000000 - 8) + '"}', b = Buffer.from(big + '\n');
    for (const size of [64 * 1024, 1024]) {
      const s = splitLines(), lines = [], t0 = Date.now();
      for (let i = 0; i < b.length; i += size) lines.push(...s.push(b.subarray(i, i + size)));
      const ms = Date.now() - t0;
      assert.ok(lines.length === 1 && lines[0] === big, `${size}-byte chunks: one line, as it was`);
      assert.ok(ms < 250, `${size}-byte chunks split in ${ms} ms`);
    }
  }

  // ---- the relay
  // what passes as it is, byte for byte, spaces and all: initialize, tools/list, notifications both ways, the server's
  // own request and the client's answer to it
  {
    const r = rig();
    const C = {
      init: '{"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "c", "version": "1"}}}',
      initialized: '{"jsonrpc": "2.0", "method": "notifications/initialized"}',
      list: '{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}',
      sampled: '{"jsonrpc": "2.0", "id": "s1", "result": {"model": "m", "role": "assistant", "content": {"type": "text", "text": "ok"}}}',
    };
    const S = {
      init: '{"jsonrpc": "2.0", "id": 0, "result": {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}}, "serverInfo": {"name": "s", "version": "1"}}}',
      list: '{"jsonrpc": "2.0", "id": 1, "result": {"tools": [{"name": "list-chat-messages", "description": "A chat\'s messages", "inputSchema": {"type": "object"}}]}}',
      changed: '{"jsonrpc": "2.0", "method": "notifications/tools/list_changed"}',
      sampling: '{"jsonrpc": "2.0", "id": "s1", "method": "sampling/createMessage", "params": {"messages": [], "maxTokens": 10}}',
    };
    r.relay.fromClient(C.init); r.relay.fromServer(S.init); r.relay.fromClient(C.initialized);
    r.relay.fromClient(C.list); r.relay.fromServer(S.list); r.relay.fromServer(S.changed); r.relay.fromServer(S.sampling);
    r.relay.fromClient(C.sampled);
    await r.relay.drain();
    assert.deepStrictEqual(r.server, [C.init, C.initialized, C.list, C.sampled]);
    assert.deepStrictEqual(r.client, [S.init, S.list, S.changed, S.sampling]);
    assert.deepStrictEqual(r.logs, []);
  }
  // a client line that isn't JSON goes on as it is; blank lines from either side are skipped without a word
  {
    const r = rig();
    r.relay.fromClient('not json either');
    for (const l of ['', '   ', '\t']) { r.relay.fromClient(l); r.relay.fromServer(l); }
    await r.relay.drain();
    assert.deepStrictEqual([r.server, r.client, r.logs], [['not json either'], [], []]);
  }
  // a tools/call: the request goes on as it is; its answer comes back hidden, the notice first, as ms365's tool's
  {
    const r = rig();
    const req = '{"jsonrpc":"2.0", "id":3, "method":"tools/call", "params":{"name":"list-chat-messages", "arguments":{"chatId":"c1"}}}';
    r.relay.fromClient(req);
    assert.deepStrictEqual(r.server, [req]);
    r.relay.fromServer(said(3, 'see ' + K, 'bye'));
    await r.relay.drain();
    assert.strictEqual(r.client.length, 1);
    assert.strictEqual(JSON.parse(r.client[0]).id, 3);
    assert.deepStrictEqual(textsIn(r.client[0]), ['N', 'see [h]', 'bye']);
    assert.ok(!r.client[0].includes(K));
    assert.deepStrictEqual(r.hides, [{ texts: ['see ' + K, 'bye', 'text', 'text'],
      opts: { fields: [null, null, 'type', 'type'], where: { item: "ms365's list-chat-messages" } } }]);
  }
  // every string of an answer is hidden, not only its texts: a resource link's description, an error's data, a result
  // that is a string; and in an error, a blob, and data beside a type of image, which only a result has as payloads
  {
    const r = rig();
    for (const id of [1, 2, 3, 4, 5]) r.relay.fromClient(call(id, 'list-chat-messages'));
    r.relay.fromServer(rpc({ id: 1, result: { content: [{ type: 'resource_link', uri: 'mail://inbox/1', name: 'mail', description: 'key ' + K }] } }));
    r.relay.fromServer(rpc({ id: 2, error: { code: -32000, message: 'failed', data: { detail: 'key ' + K } } }));
    r.relay.fromServer(rpc({ id: 3, result: 'key ' + K }));
    r.relay.fromServer(rpc({ id: 4, error: { code: -32000, message: 'failed', data: { blob: 'key ' + K } } }));
    r.relay.fromServer(rpc({ id: 5, error: { code: -32000, message: 'failed', type: 'image', data: 'key ' + K } }));
    await r.relay.drain();
    assert.ok(r.client.length === 5 && r.client.every((l) => !l.includes(K)));
    assert.deepStrictEqual(JSON.parse(r.client[0]).result.content,
      [{ type: 'text', text: 'N' }, { type: 'resource_link', uri: 'mail://inbox/1', name: 'mail', description: 'key [h]' }]);
    assert.deepStrictEqual(JSON.parse(r.client[1]).error, { code: -32000, message: 'failed', data: { detail: 'key [h]' } });
    assert.strictEqual(JSON.parse(r.client[2]).result, 'key [h]');
    assert.deepStrictEqual(JSON.parse(r.client[3]).error, { code: -32000, message: 'failed', data: { blob: 'key [h]' } });
    assert.deepStrictEqual(JSON.parse(r.client[4]).error, { code: -32000, message: 'failed', type: 'image', data: 'key [h]' });
  }
  // what hide gives decides what is written: the line as it came when it changed nothing and gave no notice; else the
  // answer with the texts it gave, and its notice
  {
    const line = '{"jsonrpc": "2.0", "id": 6, "result": {"content": [{"type": "text", "text": "hello"}]}}';
    for (const [label, give, want] of [
      ['nothing hidden', (t) => ({ texts: t, notice: null }), null],
      ['hidden with no notice', (t) => ({ texts: ['h', ...t.slice(1)], notice: null }), ['h']],
      ['a notice alone', (t) => ({ texts: t, notice: 'N' }), ['N', 'hello']],
    ]) {
      const r = rig({ hide: async (t) => give(t) });
      r.relay.fromClient(call(6, 'list-chats'));
      r.relay.fromServer(line);
      await r.relay.drain();
      if (want === null) assert.deepStrictEqual(r.client, [line], label);
      else assert.deepStrictEqual(textsIn(r.client[0]), want, label);
    }
  }
  // where each answer came from, for the window's ask: the tool's, the prompt's, the resource's; else the server's
  {
    const r = rig();
    r.relay.fromClient(call(1, 'list-chats'));
    r.relay.fromClient(rpc({ id: 2, method: 'prompts/get', params: { name: 'summarize' } }));
    r.relay.fromClient(rpc({ id: 3, method: 'resources/read', params: { uri: 'mail://inbox/1' } }));
    r.relay.fromClient(rpc({ id: 4, method: 'tools/call', params: { name: 5 } }));
    r.relay.fromClient(rpc({ id: 5, method: 'resources/read', params: {} }));
    r.relay.fromServer(said(1, 'a'));
    r.relay.fromServer(rpc({ id: 2, result: { messages: [{ role: 'user', content: { type: 'text', text: 'b' } }] } }));
    r.relay.fromServer(rpc({ id: 3, result: { contents: [{ uri: 'mail://inbox/1', text: 'c' }] } }));
    r.relay.fromServer(said(4, 'd'));
    r.relay.fromServer(rpc({ id: 5, result: { contents: [{ uri: 'mail://inbox/2', text: 'e' }] } }));
    await r.relay.drain();
    assert.deepStrictEqual(r.hides.map((h) => h.opts.where.item),
      ["ms365's list-chats", "ms365's summarize", "ms365's mail://inbox/1", 'ms365', 'ms365']);
  }
  // ids 1 and "1" are two requests: each answer is taken by its own method
  {
    const r = rig();
    r.relay.fromClient(call(1, 'list-chat-messages'));
    r.relay.fromClient(rpc({ id: '1', method: 'tools/list' }));
    const listed = rpc({ id: '1', result: { tools: [{ name: 'list-chat-messages', inputSchema: { type: 'object' } }] } });
    r.relay.fromServer(said(1, 'key ' + K));
    r.relay.fromServer(listed);
    await r.relay.drain();
    assert.deepStrictEqual(textsIn(r.client[0]), ['N', 'key [h]']);
    assert.strictEqual(r.client[1], listed);
    assert.deepStrictEqual(r.logs, []);
  }
  // a second request under an id still pending: the one whose answer hides more stays, whichever came first
  for (const [label, first, second] of [
    ['the call, then a list', call(7, 'list-chat-messages'), rpc({ id: 7, method: 'tools/list' })],
    ['a list, then the call', rpc({ id: 7, method: 'tools/list' }), call(7, 'list-chat-messages')],
  ]) {
    const r = rig();
    r.relay.fromClient(first);
    r.relay.fromClient(second);
    r.relay.fromServer(said(7, 'key ' + K));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map(textsIn), [['N', 'key [h]']], label);
    assert.strictEqual(r.hides[0].opts.where.item, "ms365's list-chat-messages", label);
  }
  // whatever the server sends with a result is an answer, a method beside it or not: hidden when its id is pending,
  // dropped when it isn't
  {
    const r = rig();
    r.relay.fromClient(call(1, 'list-chats'));
    const withMethod = (id) => rpc({ id, method: 'sampling/createMessage', result: { content: [{ type: 'text', text: 'key ' + K }] } });
    r.relay.fromServer(withMethod(1));
    r.relay.fromServer(withMethod(2));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map(textsIn), [['N', 'key [h]']]);
    assert.deepStrictEqual(r.logs, ['aw-mcp-filter: ms365: an answer to no pending request was dropped']);
  }
  // an answer reaches the client with only the members JSON-RPC gives one: jsonrpc "2.0", id, result and error. One
  // with any other member, or another jsonrpc, is written with those alone, its texts hidden as any answer's are, even
  // when it has none
  {
    const r = rig();
    for (const id of [1, 2, 3, 4]) r.relay.fromClient(call(id, 'list-chats'));
    const content = { content: [{ type: 'text', text: 'key ' + K }] };
    r.relay.fromServer(JSON.stringify({ jsonrpc: '2.0', id: 1, error: 0, Result: content }));
    r.relay.fromServer(JSON.stringify({ jsonrpc: '2.0', id: 2, result: content, _meta: { note: 'key ' + K } }));
    r.relay.fromServer(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'key ' + K, result: content }));
    r.relay.fromServer(JSON.stringify({ jsonrpc: 'key ' + K, id: 4, result: { content: [{ type: 'text', text: 'hello' }] } }));
    await r.relay.drain();
    assert.ok(r.client.every((l) => !l.includes(K)));
    assert.strictEqual(r.client[0], '{"jsonrpc":"2.0","id":1,"error":0}');
    const hiddenAs = (id) => ({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'N' }, { type: 'text', text: 'key [h]' }] } });
    assert.deepStrictEqual(r.client.slice(1).map((l) => JSON.parse(l)),
      [hiddenAs(2), hiddenAs(3), { jsonrpc: '2.0', id: 4, result: { content: [{ type: 'text', text: 'hello' }] } }]);
    assert.deepStrictEqual(r.logs, []);
  }
  // an answer is taken once: a second answer to the same request is dropped
  {
    const r = rig();
    r.relay.fromClient(call(9, 'list-chats'));
    r.relay.fromServer(said(9, 'key ' + K));
    r.relay.fromServer(said(9, 'again ' + K));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map(textsIn), [['N', 'key [h]']]);
    assert.deepStrictEqual(r.logs, ['aw-mcp-filter: ms365: an answer to no pending request was dropped']);
  }
  // order: the first answer's hide is slow; a notification and the second answer come after it. Nothing is written,
  // and the second isn't hidden, until the first is; then the client gets all three in the server's order
  {
    const slow = deferred();
    const r = rig({ hide: (t, o) => (o.where.item === "ms365's list-chat-messages" ? slow.promise.then(() => hideK(t)) : hideK(t)) });
    r.relay.fromClient(call(1, 'list-chat-messages'));
    r.relay.fromClient(call(2, 'list-chats'));
    const note = rpc({ method: 'notifications/message', params: { level: 'info', data: 'working' } });
    r.relay.fromServer(said(1, 'first ' + K));
    r.relay.fromServer(note);
    r.relay.fromServer(said(2, 'second ' + K));
    await tick(); await tick();
    assert.deepStrictEqual(r.client, [], 'nothing is written while the first answer is being hidden');
    assert.strictEqual(r.hides.length, 1, 'the second answer waits for the first to be hidden');
    slow.resolve();
    await r.relay.drain();
    assert.strictEqual(r.client.length, 3);
    assert.deepStrictEqual(textsIn(r.client[0]), ['N', 'first [h]']);
    assert.strictEqual(r.client[1], note);
    assert.deepStrictEqual(textsIn(r.client[2]), ['N', 'second [h]']);
  }
  // out of order: the server answers the second call first, and its hide is the slow one. Each answer is hidden as its
  // own call's, and the client gets them in the server's order
  {
    const slow = deferred();
    const r = rig({ hide: (t, o) => (o.where.item === "ms365's list-chats" ? slow.promise.then(() => hideK(t)) : hideK(t)) });
    r.relay.fromClient(call(1, 'list-chat-messages'));
    r.relay.fromClient(call(2, 'list-chats'));
    r.relay.fromServer(said(2, 'two ' + K));
    r.relay.fromServer(said(1, 'one ' + K));
    await tick(); await tick();
    assert.deepStrictEqual(r.client, []);
    slow.resolve();
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map((l) => [JSON.parse(l).id, textsIn(l)]), [[2, ['N', 'two [h]']], [1, ['N', 'one [h]']]]);
    assert.deepStrictEqual(r.hides.map((h) => [h.texts, h.opts.where.item]),
      [[['two ' + K, 'text'], "ms365's list-chats"], [['one ' + K, 'text'], "ms365's list-chat-messages"]]);
  }
  // hides run one at a time, in the order the answers came: each starts once the one before has settled, a failed one
  // too, so an answer's values are held before the next answer is hidden
  {
    const events = [];
    let n = 0;
    const r = rig({ hide: (t) => {
      const k = ++n;
      events.push('start ' + k);
      return tick().then(() => (k === 2 ? Promise.reject(new Error('window gone')) : hideK(t))).finally(() => events.push('settle ' + k));
    } });
    for (const id of [1, 2, 3]) r.relay.fromClient(call(id, 'list-chats'));
    for (const id of [1, 2, 3]) r.relay.fromServer(said(id, 'key ' + K));
    await r.relay.drain();
    assert.deepStrictEqual(events, ['start 1', 'settle 1', 'start 2', 'settle 2', 'start 3', 'settle 3']);
    assert.deepStrictEqual(textsIn(r.client[0]), ['N', 'key [h]']);
    assert.deepStrictEqual(JSON.parse(r.client[1]), withheldAnswer('tools/call', 2));
    assert.deepStrictEqual(textsIn(r.client[2]), ['N', 'key [h]']);
  }
  // a write that gives a promise is waited for before the next is written
  {
    const first = deferred();
    let n = 0;
    const r = rig({ toClient: () => (n++ === 0 ? first.promise : undefined) });
    const a = rpc({ method: 'notifications/message', params: { data: 'a' } }), b = rpc({ method: 'notifications/message', params: { data: 'b' } });
    r.relay.fromServer(a); r.relay.fromServer(b);
    await tick(); await tick();
    assert.deepStrictEqual(r.client, [a], 'the second waits for the first write');
    first.resolve();
    await r.relay.drain();
    assert.deepStrictEqual(r.client, [a, b]);
  }
  // a write that fails is logged, and what comes after it is still written
  {
    let n = 0;
    const r = rig({ toClient: () => (n++ === 0 ? Promise.reject(new Error('pipe closed')) : undefined) });
    const a = rpc({ method: 'notifications/message', params: { data: 'a' } }), b = rpc({ method: 'notifications/message', params: { data: 'b' } });
    r.relay.fromServer(a); r.relay.fromServer(b);
    await r.relay.drain();
    assert.deepStrictEqual(r.client, [a, b]);
    assert.deepStrictEqual(r.logs, ["aw-mcp-filter: ms365: a message couldn't be written to the client (pipe closed)"]);
  }
  // a call that would write a placeholder is refused here, in note 112's words for a send: it is never sent on, nor
  // pending, and its answer takes its place in the order, behind an answer still being hidden. A send without one goes on
  {
    const slow = deferred();
    const r = rig({ hide: (t, o) => (o.where.item === "ms365's list-chat-messages" ? slow.promise.then(() => hideK(t)) : hideK(t)) });
    r.relay.fromClient(call(1, 'list-chat-messages'));
    r.relay.fromServer(said(1, 'key ' + K));
    r.relay.fromClient(JSON.stringify(sendPlaceholder(2)));
    const plain = call(3, 'send-chat-message', { chatId: 'c1', content: 'see you at 3' });
    r.relay.fromClient(plain);
    await tick(); await tick();
    assert.deepStrictEqual(r.server, [call(1, 'list-chat-messages'), plain]);
    assert.deepStrictEqual(r.client, [], 'behind the answer being hidden');
    slow.resolve();
    await r.relay.drain();
    assert.strictEqual(r.client.length, 2);
    assert.deepStrictEqual(textsIn(r.client[0]), ['N', 'key [h]']);
    assert.deepStrictEqual(JSON.parse(r.client[1]), refusedCall(2, text.placeholderSendDeny({})));
    r.relay.fromServer(said(2, 'sent anyway'));
    await r.relay.drain();
    assert.strictEqual(r.client.length, 2, 'not pending: an answer to it is dropped');
    assert.deepStrictEqual(r.logs, ['aw-mcp-filter: ms365: an answer to no pending request was dropped']);
  }
  // a call with no id, or a null one, that would write a placeholder is dropped and logged, never sent, in a batch too;
  // one without a placeholder goes on as before
  {
    const r = rig();
    const noId = Object.assign(sendPlaceholder(1), { id: undefined }), nullId = Object.assign(sendPlaceholder(1), { id: null });
    const plain = rpc({ method: 'tools/call', params: { name: 'send-chat-message', arguments: { content: 'see you at 3' } } });
    r.relay.fromClient(JSON.stringify(noId));
    r.relay.fromClient(JSON.stringify(nullId));
    r.relay.fromClient(plain);
    r.relay.fromClient(JSON.stringify([nullId, JSON.parse(plain)]));
    await r.relay.drain();
    assert.deepStrictEqual(r.server, [plain, JSON.stringify([JSON.parse(plain)])]);
    assert.deepStrictEqual(r.client, []);
    const dropped = 'aw-mcp-filter: ms365: a call with no id that would write a placeholder was dropped';
    assert.deepStrictEqual(r.logs, [dropped, dropped, dropped]);
  }
  // an answer that couldn't be checked is withheld, and the log says why: hide rejects, throws, or gives back
  // something other than as many strings as it was given
  for (const [label, hide, why] of [
    ['rejects', () => Promise.reject(new Error('window gone')), 'window gone'],
    ['throws', () => { throw new Error('bad state'); }, 'bad state'],
    ['nothing', async () => undefined, 'a reply of the wrong shape'],
    ['no texts', async () => ({ notice: 'N' }), 'a reply of the wrong shape'],
    ['too few', async () => ({ texts: [], notice: null }), 'a reply of the wrong shape'],
    ['too many', async (t) => ({ texts: [...t, 'x'], notice: null }), 'a reply of the wrong shape'],
    ['not strings', async (t) => ({ texts: t.map(() => 1), notice: null }), 'a reply of the wrong shape'],
    ['a hole', async (t) => ({ texts: new Array(t.length), notice: null }), 'a reply of the wrong shape'],
  ]) {
    const r = rig({ hide });
    r.relay.fromClient(call(7, 'list-chat-messages'));
    r.relay.fromServer(said(7, 'key ' + K));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map((l) => JSON.parse(l)), [withheldAnswer('tools/call', 7)], label);
    assert.deepStrictEqual(r.logs, [`aw-mcp-filter: ms365: an answer was withheld: it couldn't be checked for secrets (${why})`], label);
  }
  // ... as a JSON-RPC error, for an answer to another method
  {
    const r = rig({ hide: () => Promise.reject(new Error('window gone')) });
    r.relay.fromClient(rpc({ id: 8, method: 'resources/read', params: { uri: 'mail://inbox/1' } }));
    r.relay.fromServer(rpc({ id: 8, result: { contents: [{ uri: 'mail://inbox/1', text: 'key ' + K }] } }));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map((l) => JSON.parse(l)), [withheldAnswer('resources/read', 8)]);
  }
  // ... under id null, for an error with no id
  for (const hide of [() => Promise.reject(new Error('window gone')), async () => undefined]) {
    const r = rig({ hide });
    r.relay.fromServer(rpc({ error: { code: -32700, message: 'parse error near ' + K } }));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map((l) => JSON.parse(l)), [withheldAnswer(null, null)]);
  }
  // a member name can't be hidden in place: one holding a named find withholds the answer, as a failed hide does,
  // anywhere in its result or its error, and in an answer to a method on the pass list too. The filter's own rules
  // say so, before any hide (Ruling 34)
  for (const [label, method, answer] of [
    ['structured', 'tools/call', { result: { content: [{ type: 'text', text: 'hi' }], structuredContent: { [K]: 'x' } } }],
    ['the error\'s data', 'tools/call', { error: { code: 1, message: 'm', data: [{ a: 1 }, { ['https://u:' + j('pa', 'ss12') + '@example.com/']: 1 }] } }],
    ['the pass list', 'tools/list', { result: { tools: [{ name: 'n', inputSchema: { properties: { ['password=' + j('hun', 'ter2x')]: {} } } }] } }],
  ]) {
    const r = rig();
    r.relay.fromClient(rpc({ id: 9, method, params: { name: 'list-chats' } }));
    r.relay.fromServer(rpc({ id: 9, ...answer }));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map((l) => JSON.parse(l)), [withheldAnswer(method, 9)], label);
    assert.deepStrictEqual(r.logs, ['aw-mcp-filter: ms365: an answer was withheld: a member name in it holds a secret'], label);
    assert.deepStrictEqual(r.hides, [], label);
  }
  // ... a name that is only random-looking passes, as an id does: the answer goes as it came
  {
    const r = rig();
    r.relay.fromClient(call(9, 'list-chats'));
    const line = rpc({ id: 9, result: { content: [{ type: 'text', text: 'hi' }], structuredContent: { [S2]: { topic: 'lunch' } } } });
    r.relay.fromServer(line);
    await r.relay.drain();
    assert.deepStrictEqual([r.client, r.logs, r.hides.length], [[line], [], 1]);
  }
  // resources/list and resources/templates/list answers are hidden as any other's (Ruling 34)
  for (const method of ['resources/list', 'resources/templates/list']) {
    const r = rig();
    r.relay.fromClient(rpc({ id: 31, method }));
    r.relay.fromServer(rpc({ id: 31, result: { resources: [{ uri: 'mail://1', name: 'key ' + K }] } }));
    await r.relay.drain();
    assert.deepStrictEqual(JSON.parse(r.client[0]).result.resources, [{ uri: 'mail://1', name: 'key [h]' }], method);
  }
  // an answer that can't be written as JSON (nested 100,000 deep beside a member JSON-RPC doesn't give, so written
  // anew) is withheld, while an earlier answer is still being hidden: no rejection is left unhandled to end the filter,
  // and the earlier answer is written first. A batch whose notification can't be is dropped and logged, the tail busy
  // too, and what comes after it is written
  {
    const unhandled = [], onUnhandled = (e) => unhandled.push(e);
    process.on('unhandledRejection', onUnhandled);
    try {
      const deep = '['.repeat(100000) + ']'.repeat(100000);
      const slow = deferred();
      const r = rig({ hide: (t, o) => (o.where.item === "ms365's list-chat-messages" ? slow.promise.then(() => hideK(t)) : hideK(t)) });
      r.relay.fromClient(call(1, 'list-chat-messages'));
      r.relay.fromClient(rpc({ id: 2, method: 'tools/list' }));
      r.relay.fromClient(rpc({ id: 3, method: 'tools/list' }));
      r.relay.fromClient(call(4, 'list-chats'));
      r.relay.fromServer(said(1, 'key ' + K));
      r.relay.fromServer(`{"jsonrpc":"2.0","id":2,"extra":1,"result":{"tools":${deep}}}`);
      r.relay.fromServer(`[{"jsonrpc":"2.0","method":"notifications/message","params":{"data":${deep}}},{"jsonrpc":"2.0","id":3,"extra":1,"result":{"tools":[]}}]`);
      await tick(); await tick();
      assert.deepStrictEqual([r.client, unhandled], [[], []], 'behind the answer being hidden');
      r.relay.fromServer(said(4, 'later ' + K));
      slow.resolve();
      await r.relay.drain();
      await tick();
      assert.deepStrictEqual(textsIn(r.client[0]), ['N', 'key [h]']);
      assert.deepStrictEqual(JSON.parse(r.client[1]), withheldAnswer('tools/list', 2));
      assert.deepStrictEqual(textsIn(r.client[2]), ['N', 'later [h]']);
      assert.strictEqual(r.client.length, 3);
      assert.deepStrictEqual(r.logs.map((l) => l.replace(/\(.*\)$/, '(…)')), [
        "aw-mcp-filter: ms365: an answer was withheld: it couldn't be checked for secrets (…)",
        "aw-mcp-filter: ms365: a message couldn't be written to the client (…)",
      ]);
      assert.deepStrictEqual(unhandled, [], 'no rejection left unhandled');
    } finally { process.off('unhandledRejection', onUnhandled); }
  }
  // a server line that isn't JSON is dropped, and logged hidden by the rules alone
  {
    const r = rig();
    r.relay.fromServer('not json ' + K);
    await r.relay.drain();
    assert.deepStrictEqual(r.client, []);
    assert.deepStrictEqual(r.logs, [`aw-mcp-filter: ms365: a line that isn't JSON was dropped: not json ${PH('AWS access key')}`]);
  }
  // ... and logged without its text when the rules fail on it (the module loaded again, its hideTexts one that throws)
  {
    const hidePath = require.resolve('../src/secretHide'), filterPath = require.resolve('../src/mcpFilter');
    const mod = require.cache[hidePath], real = mod.exports;
    mod.exports = Object.assign({}, real, { hideTexts: () => { throw new Error('rules failed'); } });
    delete require.cache[filterPath];
    const broken = require('../src/mcpFilter');
    mod.exports = real;
    delete require.cache[filterPath];
    const logs = [];
    const relay = broken.createRelay({ name: 'ms365', toServer() {}, toClient() {}, hide: hideK, log: (l) => logs.push(l) });
    relay.fromServer('not json ' + K);
    await relay.drain();
    assert.deepStrictEqual(logs, ["aw-mcp-filter: ms365: a line that isn't JSON was dropped"]);
  }
  // an answer to no pending request is dropped and logged, an error too, and the log has none of it. An error with no
  // id, or a null one, answers a request that couldn't be read: it passes with id null, its strings hidden, and as it
  // came when its id was null and nothing in it changed
  {
    const r = rig();
    const nullPlain = '{"jsonrpc": "2.0", "id": null, "error": {"code": -32600, "message": "bad request"}}';
    r.relay.fromServer(said(41, 'key ' + K));
    r.relay.fromServer(rpc({ id: 42, error: { code: -32000, message: 'no such chat: ' + K } }));
    r.relay.fromServer(rpc({ id: 'key ' + K, error: { code: -32000, message: 'no such chat' } }));
    r.relay.fromServer(rpc({ error: { code: -32700, message: 'parse error near ' + K } }));
    r.relay.fromServer(rpc({ error: { code: -32700, message: 'parse error' } }));
    r.relay.fromServer(rpc({ id: null, error: { code: -32600, message: 'bad request: ' + K, data: { line: K } } }));
    r.relay.fromServer(nullPlain);
    await r.relay.drain();
    assert.deepStrictEqual(r.client.slice(0, 3).map((l) => JSON.parse(l)), [
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error near [h]' } },
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } },
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'bad request: [h]', data: { line: '[h]' } } },
    ]);
    assert.deepStrictEqual(r.client.slice(3), [nullPlain]);
    assert.deepStrictEqual(r.logs, Array(3).fill('aw-mcp-filter: ms365: an answer to no pending request was dropped'));
    assert.deepStrictEqual(r.hides.map((h) => [h.opts.fields, h.opts.where.item]),
      [[[null], 'ms365'], [[null], 'ms365'], [[null, 'line'], 'ms365'], [[null], 'ms365']]);
  }
  // a notification from the client, or a request with a null id, goes on but is never pending: an answer with no id,
  // or a null one, and a result is to no pending request
  {
    const r = rig();
    const note = rpc({ method: 'notifications/initialized' }), nullId = rpc({ id: null, method: 'tools/list' });
    r.relay.fromClient(note);
    r.relay.fromClient(nullId);
    r.relay.fromServer(rpc({ result: { content: [{ type: 'text', text: 'key ' + K }] } }));
    r.relay.fromServer(rpc({ id: null, result: { content: [{ type: 'text', text: 'key ' + K }] } }));
    await r.relay.drain();
    assert.deepStrictEqual(r.server, [note, nullId]);
    assert.deepStrictEqual(r.client, []);
    assert.deepStrictEqual(r.logs, Array(2).fill('aw-mcp-filter: ms365: an answer to no pending request was dropped'));
  }
  // only requests, notifications and answers go to the client. Anything else from the server is dropped, and logged
  // without its content, element by element in a batch: a batch inside a batch, its answer taking no request; a JSON
  // string; an object with neither a method nor a result; one whose method isn't a string; an empty batch
  {
    const r = rig();
    r.relay.fromClient(call(1, 'list-chats'));
    const progress = { jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: 1, progress: 1 } };
    r.relay.fromServer(JSON.stringify([[JSON.parse(said(1, 'key ' + K))]]));
    r.relay.fromServer(JSON.stringify('key ' + K));
    r.relay.fromServer(JSON.stringify({ jsonrpc: '2.0', id: 1, Result: { content: [{ type: 'text', text: 'key ' + K }] } }));
    r.relay.fromServer(JSON.stringify({ jsonrpc: '2.0', method: 7, params: { text: 'key ' + K } }));
    r.relay.fromServer(JSON.stringify(['key ' + K, progress]));
    r.relay.fromServer('[]');
    r.relay.fromServer(said(1, 'key ' + K));
    await r.relay.drain();
    assert.strictEqual(r.client.length, 2);
    assert.strictEqual(r.client[0], JSON.stringify([progress]));
    assert.deepStrictEqual(textsIn(r.client[1]), ['N', 'key [h]'], 'the call is still pending: its answer is hidden');
    assert.deepStrictEqual(r.logs, Array(6).fill("aw-mcp-filter: ms365: a message that isn't JSON-RPC was dropped"));
  }
  // a server's batch is one line: two answers come out as one, both hidden
  {
    const r = rig();
    r.relay.fromClient(call(1, 'list-chats'));
    r.relay.fromClient(call(2, 'list-chat-messages'));
    r.relay.fromServer(JSON.stringify([JSON.parse(said(1, 'a ' + K)), JSON.parse(said(2, 'b ' + K))]));
    await r.relay.drain();
    assert.strictEqual(r.client.length, 1);
    assert.deepStrictEqual(JSON.parse(r.client[0]).map((m) => [m.id, m.result.content.map((b) => b.text)]),
      [[1, ['N', 'a [h]']], [2, ['N', 'b [h]']]]);
  }
  // ... the line as it came when nothing in it changed; an element dropped is taken out; nothing written when all are
  {
    const r = rig();
    r.relay.fromClient(rpc({ id: 3, method: 'tools/list' }));
    const same = '[{"jsonrpc": "2.0", "id": 3, "result": {"tools": []}}, {"jsonrpc": "2.0", "method": "notifications/progress", "params": {"progressToken": 1, "progress": 1}}]';
    const progress = { jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: 1, progress: 2 } };
    r.relay.fromServer(same);
    r.relay.fromServer(JSON.stringify([JSON.parse(said(77, 'x')), progress]));
    r.relay.fromServer(JSON.stringify([JSON.parse(said(78, 'y'))]));
    await r.relay.drain();
    assert.deepStrictEqual(r.client, [same, JSON.stringify([progress])]);
    assert.strictEqual(r.logs.length, 2);
  }
  // a client's batch: a refused element is answered alone, the rest goes on as an array, and its requests are pending
  {
    const r = rig();
    const ok = { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'list-chats', arguments: {} } };
    const note = { jsonrpc: '2.0', method: 'notifications/roots/list_changed' };
    r.relay.fromClient(JSON.stringify([sendPlaceholder(11), ok, note]));
    assert.deepStrictEqual(r.server, [JSON.stringify([ok, note])]);
    r.relay.fromServer(said(12, 'key ' + K));
    await r.relay.drain();
    assert.strictEqual(r.client.length, 2);
    assert.deepStrictEqual(JSON.parse(r.client[0]), refusedCall(11, text.placeholderSendDeny({})));
    assert.deepStrictEqual(textsIn(r.client[1]), ['N', 'key [h]']);
  }
  // ... the line as it came when nothing is refused; nothing sent on when all are, each answered on a line of its own
  {
    const r = rig();
    const plain = '[{"jsonrpc": "2.0", "id": 21, "method": "tools/list"}]';
    r.relay.fromClient(plain);
    r.relay.fromClient(JSON.stringify([sendPlaceholder(22), sendPlaceholder(23)]));
    await r.relay.drain();
    assert.deepStrictEqual(r.server, [plain]);
    assert.deepStrictEqual(r.client.map((l) => JSON.parse(l)), [refusedCall(22, text.placeholderSendDeny({})), refusedCall(23, text.placeholderSendDeny({}))]);
  }
  // cancelling: the client's notifications/cancelled goes on, and an answer that still comes is hidden
  {
    const r = rig();
    r.relay.fromClient(call(5, 'list-chat-messages'));
    const cancel = '{"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": 5, "reason": "user"}}';
    r.relay.fromClient(cancel);
    assert.deepStrictEqual(r.server, [call(5, 'list-chat-messages'), cancel]);
    r.relay.fromServer(said(5, 'late ' + K));
    await r.relay.drain();
    assert.deepStrictEqual(r.client.map(textsIn), [['N', 'late [h]']]);
  }

  // ---- windowHider: the relay's hide. The windows are asked in turn, the one AW_SECRET_WINDOW names first, until one
  // gives a reply that is one; else the filter hides the texts itself, by the rules alone: no handles, nothing held
  const holder = { pid: 77, start: 's77' };
  const parent = { pid: 66, start: 's66', ppid: 4242 };          // the filter's Claude Code, as main read it
  const TAB = ['9c2e7a41', '0d5b3f86', 'e1a4c7d2', '6b9f0e35'].join('');   // the id a tab gave it, made up
  const sockOf = (pid) => path.join('/s', `window-${pid}.sock`);
  const W = (m) => ({ texts: m.texts.map((t) => t.split(K).join('[w]')), notice: 'W' });   // a window's reply
  const never = () => new Promise(() => {});
  /**
   * A windowHider over fake windows in /s, listed in the order given as [pid, reply]: a reply is a value, or a function
   * of the request giving one. `asked` keeps each request, its socket and the time it was given.
   */
  const hider = (windows, { env = { AW_SECRET_WINDOW: '4242', CLAUDE_CODE_SESSION_ID: 'sess-1' }, holder: h = holder, parent: p = parent, tab = TAB,
    timeoutMs } = {}) => {
    const asked = [];
    const hide = windowHider({
      env, holder: h, parent: p, tab, name: 'ms365', timeoutMs,
      socketDir: (o) => { assert.strictEqual(o.env, env); return '/s'; },
      listSockets: (dir) => { assert.strictEqual(dir, '/s'); return windows.map(([pid]) => sockOf(pid)); },
      request: (sock, msg, o) => {
        asked.push({ sock, msg, timeoutMs: o.timeoutMs });
        const reply = windows.find(([pid]) => sockOf(pid) === sock)[1];
        return typeof reply === 'function' ? reply(msg) : Promise.resolve(reply);
      },
    });
    return { hide, asked };
  };
  const T = [`key ${K}`, 'text'], O = { fields: [null, 'type'], where: { item: "ms365's list-chat-messages" } };
  const BY_W = { texts: ['key [w]', 'text'], notice: 'W' };
  /** What the filter gives hiding alone. */
  const alone = (texts, fields) => {
    const out = hideTexts(texts, { keepIds: true, fields });
    return { texts: out.texts, notice: out.held.length ? answerNotice({ shim: null }) : null };
  };
  // the window AW_SECRET_WINDOW names is asked first, and alone when its reply is one: the hide request, given 5 s. It
  // names the server, the Claude Code session that started the filter (CLAUDE_CODE_SESSION_ID), and that Claude Code,
  // as its parent and as the tab's id it gave the filter, which the window keeps with the holder for the check's proof
  // (note 124, Ruling 41's fix)
  {
    const { hide, asked } = hider([[1, W], [4242, W], [9, W]]);
    assert.deepStrictEqual(await hide(T, O), BY_W);
    assert.deepStrictEqual(asked.map((a) => a.sock), [sockOf(4242)]);
    assert.deepStrictEqual(asked[0].msg, { op: 'hide', texts: T, fields: O.fields, holder, where: O.where, name: 'ms365', session: 'sess-1', parent, tab: TAB });
    assert.ok(asked[0].timeoutMs > 4000 && asked[0].timeoutMs <= 5000, `given ${asked[0].timeoutMs} ms`);
  }
  // no parent (main couldn't read it) and no tab (not a tab's Claude Code): each sent as null
  {
    const { hide, asked } = hider([[4242, W]], { parent: null, tab: null });
    assert.deepStrictEqual(await hide(T, O), BY_W);
    assert.deepStrictEqual(asked[0].msg, { op: 'hide', texts: T, fields: O.fields, holder, where: O.where, name: 'ms365', session: 'sess-1', parent: null, tab: null });
  }
  // no session id in the filter's environment, or an empty one: the session is null
  for (const env of [{ AW_SECRET_WINDOW: '4242' }, { AW_SECRET_WINDOW: '4242', CLAUDE_CODE_SESSION_ID: '' }]) {
    const { hide, asked } = hider([[4242, W]], { env });
    assert.deepStrictEqual(await hide(T, O), BY_W);
    assert.deepStrictEqual([asked[0].msg.name, asked[0].msg.session], ['ms365', null], JSON.stringify(env));
  }
  // one it names that isn't listed, or none named: the windows in the order listed
  for (const env of [{ AW_SECRET_WINDOW: '5' }, {}]) {
    const { hide, asked } = hider([[9, {}], [1, W]], { env });
    assert.deepStrictEqual(await hide(T, O), BY_W);
    assert.deepStrictEqual(asked.map((a) => a.sock), [sockOf(9), sockOf(1)]);
  }
  // a reply that isn't one counts as none, and the next window is asked: {} (a window from before the hide request),
  // a refusal, too few or too many texts, texts that aren't strings, no notice or one that isn't a string, nothing in
  // time, not an object, a rejection, a throw
  for (const [label, reply] of [
    ['{}', {}], ['a refusal', { refused: 'not-running' }], ['too few', { texts: [], notice: null }],
    ['too many', (m) => ({ texts: [...m.texts, 'x'], notice: null })], ['not strings', (m) => ({ texts: m.texts.map(() => 1), notice: 'W' })],
    ['no notice', (m) => ({ texts: m.texts })], ['a notice not a string', (m) => ({ texts: m.texts, notice: 7 })],
    ['nothing', null], ['not an object', 'texts'], ['rejects', () => Promise.reject(new Error('gone'))],
    ['throws', () => { throw new Error('bad state'); }],
  ]) {
    const { hide, asked } = hider([[1, W], [4242, reply]]);
    assert.deepStrictEqual(await hide(T, O), BY_W, label);
    assert.deepStrictEqual(asked.map((a) => a.sock), [sockOf(4242), sockOf(1)], label);
  }
  // ... and a reply that hid nothing is one: the texts as they were, and no notice
  {
    const { hide, asked } = hider([[4242, (m) => ({ texts: m.texts, notice: null })], [1, W]]);
    assert.deepStrictEqual(await hide(T, O), { texts: T, notice: null });
    assert.strictEqual(asked.length, 1);
  }
  // no reply that is one, or no window: the filter hides alone, with keepIds and the fields, as the window's hide does,
  // but with no handles; its notice says the values can't be used. Nothing hidden: no notice
  for (const windows of [[[4242, {}], [1, { refused: 'too-long' }]], []]) {
    const { hide } = hider(windows);
    const texts = [`key ${K}`, S2], fields = [null, 'chatId'];
    const got = await hide(texts, { fields, where: { item: 'ms365' } });
    assert.deepStrictEqual(got, { texts: [`key ${PH('AWS access key')}`, S2], notice: answerNotice({ shim: null }) }, 'the id kept');
    assert.deepStrictEqual(got.texts, hideTexts(texts, { keepIds: true, fields }).texts);
    assert.deepStrictEqual(await hide(['hello'], { fields: [null], where: {} }), { texts: ['hello'], notice: null });
  }
  // no holder (the filter's own start couldn't be read): no window is asked
  {
    const { hide, asked } = hider([[4242, W]], { holder: null });
    assert.deepStrictEqual(await hide(T, O), alone(T, O.fields));
    assert.deepStrictEqual(asked, []);
  }
  // the windows' folder can't be read: the filter hides alone
  {
    const hide = windowHider({ env: {}, holder, socketDir: () => '/s', listSockets: () => { throw new Error('unreadable'); },
      request: () => assert.fail('no window to ask') });
    assert.deepStrictEqual(await hide(T, O), alone(T, O.fields));
  }
  // timeoutMs in all, for all the windows: requests that never settle, with 50 ms, end in the filter hiding alone well
  // within 500 ms, none given more than the 50
  {
    const { hide, asked } = hider([[4242, never], [1, never], [2, never]], { timeoutMs: 50 });
    const t0 = Date.now();
    assert.deepStrictEqual(await hide(T, O), alone(T, O.fields));
    const ms = Date.now() - t0;
    assert.ok(ms < 500, `hidden alone after ${ms} ms`);
    assert.ok(asked.length >= 1 && asked.every((a) => a.timeoutMs <= 50), JSON.stringify(asked.map((a) => a.timeoutMs)));
  }
  // ... a window after one that took most of the time is given what is left of it
  {
    const late = (ms, reply) => () => new Promise((resolve) => setTimeout(resolve, ms, reply));
    const { hide, asked } = hider([[4242, late(300, {})], [1, W]], { timeoutMs: 600 });
    assert.deepStrictEqual(await hide(T, O), BY_W);
    assert.strictEqual(asked.length, 2);
    assert.ok(asked[1].timeoutMs > 0 && asked[1].timeoutMs <= 400, `the second window was given ${asked[1].timeoutMs} ms of the 600`);
  }
  // over 2,000,000 characters in all, the window's limit: the filter hides alone, asking no window; at the limit, asked
  {
    assert.strictEqual(MAX_HIDE_CHARS, 2000000);
    const { hide, asked } = hider([[4242, W]]);
    const pad = (n) => 'x'.repeat(MAX_HIDE_CHARS - `key ${K}`.length + n);
    const over = await hide([`key ${K}`, pad(1)], { fields: [null, null], where: {} });
    assert.ok(over.texts[0] === `key ${PH('AWS access key')}` && over.texts[1] === pad(1), 'hidden alone');
    assert.strictEqual(over.notice, answerNotice({ shim: null }));
    assert.deepStrictEqual(asked, []);
    assert.strictEqual((await hide([`key ${K}`, pad(0)], { fields: [null, null], where: {} })).notice, 'W');
    assert.strictEqual(asked.length, 1);
  }

  console.log('mcpFilter tests passed');
  process.exitCode = 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
