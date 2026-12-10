'use strict';

/**
 * A stand-in for the Anthropic client. `replies` are the messages `stream(...).finalMessage()` resolves to, in turn;
 * an Error is thrown instead. `counts` are the `input_tokens` `countTokens` returns, in turn. Each request is
 * recorded on `client.requests` as `{ kind: 'stream' | 'count', body }`.
 */
function fakeClient({ counts = [], replies = [] } = {}) {
  const requests = [];
  const nextCount = [...counts];
  const nextReply = [...replies];
  return {
    requests,
    messages: {
      stream(body) {
        requests.push({ kind: 'stream', body });
        return {
          finalMessage: async () => {
            if (nextReply.length === 0) throw new Error('fakeClient: no reply left');
            const reply = nextReply.shift();
            if (reply instanceof Error) throw reply;
            return reply;
          },
        };
      },
      countTokens(body) {
        requests.push({ kind: 'count', body });
        if (nextCount.length === 0) throw new Error('fakeClient: no count left');
        return { input_tokens: nextCount.shift() };
      },
    },
  };
}

/**
 * A stand-in for `fetch`. `routes` maps '<METHOD> <path and query>' (the URL after its origin) to a response spec
 * `{ status, json }`, to an array of specs used in order (the last one repeats), or to a function from the request
 * to a spec. A spec may carry `bytes` (a Buffer), which the response's `arrayBuffer()` gives back. Each request is
 * recorded on `fetch.requests` as `{ method, url, headers, body }`, the body parsed when it is JSON and a Buffer kept
 * as it is. An unrouted request throws (so a route function that throws stands in for no answer).
 */
function fakeFetch(routes = {}) {
  const requests = [];
  const used = new Map();
  async function fetch(url, init = {}) {
    const method = init.method || 'GET';
    let body = init.body === undefined ? null : init.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { /* keep the text */ } }
    const request = { method, url: String(url), headers: { ...(init.headers || {}) }, body };
    requests.push(request);
    const u = new URL(request.url);
    const key = `${method} ${u.pathname}${u.search}`;
    if (!Object.prototype.hasOwnProperty.call(routes, key)) throw new Error(`fakeFetch: no route for ${key}`);
    let spec = routes[key];
    if (Array.isArray(spec)) {
      const i = used.get(key) || 0;
      used.set(key, i + 1);
      spec = spec[Math.min(i, spec.length - 1)];
    } else if (typeof spec === 'function') {
      spec = spec(request);
    }
    const status = spec.status === undefined ? 200 : spec.status;
    const json = spec.json === undefined ? {} : spec.json;
    const text = async () => JSON.stringify(json);
    const bytes = spec.bytes === undefined ? Buffer.alloc(0) : spec.bytes;
    const arrayBuffer = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { ok: status >= 200 && status < 300, status, json: async () => json, text, arrayBuffer };
  }
  fetch.requests = requests;
  return fetch;
}

module.exports = { fakeClient, fakeFetch };
