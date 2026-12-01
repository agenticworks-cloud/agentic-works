# Teams part: More options on a message — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every message in a chirp conversation tab gets Teams' **⋯ (More options)**, with **Reply with quote**, **Copy link** and, on Sean's own messages, **Delete** at once with **Undo**, in chats and in channels.

**Architecture:** The page (`media/conversation.js`) shows each change at once and asks the host. The host (`src/conversation.js`) checks the request against its own copy and calls Graph through `api.js` and the sender, which owns retries and outcomes. It holds a change over stale polls for 30 s, rewrites the conversation's file and sends the page the message as it now is. Two small pure modules carry the rules: `src/quotes.js` (Teams' quote form, read and built) and `src/deletions.js` (which deleted messages show).

**Tech Stack:** Plain CommonJS JavaScript in a VS Code extension (a webview page and the extension host); `node:test` with a fake Graph (`test/host.test.js`) and jsdom for the page (`test/conversationPage.test.js`). No new dependencies.

**Spec:** `parts/teams/docs/notes/101-design.md`, section [More options on a message](../../../parts/teams/docs/notes/101-design.md#more-options-on-a-message). Read the whole section before any task. Every host task leans on "Delete and Undo", "Which deleted messages show" and "Reply with quote".

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when the work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- Public repo: no company names, no lowercase company name, not the old name. Examples use "Product Team", "chirp-test" and invented people (root `test/noCompanyNames.test.js`, `test/noOldName.test.js`).
- No new Graph permission: `CHAT_SCOPES` and `CHANNEL_SCOPES` in `src/auth.js` stay as they are.
- Tests never call Graph live; it is faked. Live calls happen only in Task 2, each with Sean's go at the time. Anything posted in a channel goes only to chirp-test.
- Words, verbatim:
  - Page: `This message has been deleted.`, `Undo`, `Restoring…`, `Reply with quote`, `Copy link`, `Delete`, the button `⋯` with the title `More options`, `Link copied`, and on a quote card `×` titled `Remove quote`.
  - Host notes: `chirp can't delete channel messages with this login.`, `Teams refused the delete (<status>).`, `Teams refused to restore it (<status>).`, `Teams didn't answer. The next check will show whether it went through.` and `Not sent: the quoted message is gone.`
  - Sidebar: `You: This message has been deleted.` (or the sender's first name).
  - File: `[deleted]`, and a quote as `> Sender (id …): text`.
- Times:
  - A change is held over polls for 30 s (`REACTION_SETTLE_MS`, 30000).
  - A 429 or 503 waits Retry-After, else 5 s (`RETRY_AFTER_DEFAULT_MS`, 5000), and is tried once more.
  - "Link copied" stays 2 s. Notes stay 8 s, as reaction notes do.
- A quote's preview is at most 120 characters (`QUOTE_PREVIEW_CHARS`).
- Commands, from the repo root:
  - one task's tests: `cd parts/teams && node --test test/<file>.test.js`;
  - the part: `make -C parts/teams test`;
  - everything: `make test`.
  New test files are picked up by `test/*.test.js`.

## Review Focus

1. **Deleting a message just sent from the tab** (a chat message, or a channel reply): the delete goes to its own path at once, and a reply goes with its post (Task 7 `a message just sent can be deleted at once`, Task 9 `a sent reply sits in its card, with its post`).
2. **Closing the tab while a delete or an Undo is under way:** no file is rewritten and nothing throws (Task 7 `a tab closed during a delete is left alone`).
3. **Delete or Undo clicked twice:** one Graph call each, and a second Undo finds nothing to restore (Task 7 `only my own messages, and each change once`).
4. **A quoted message with markup, several lines or more than 120 characters:** what's sent and the card show it plain, on one line and cut at 120; the file keeps Teams' preview on one line (Task 3 `building a quote of chirp's copy`, Task 5 `a quote is one line above the text`, Task 10 `Reply with quote: a card above the chat's box`).
5. **A message near the bottom of the window:** the ⋯ menu opens above it, inside the window (Task 9 `near the bottom the menu opens above`).

---

### Task 1: Graph and the Teams endpoints

**Files:**
- Modify: `parts/teams/src/graph.js`, `parts/teams/src/api.js`
- Test: `parts/teams/test/graph.test.js`, `parts/teams/test/api.test.js`

**Interfaces:**
- Produces:
  - `g.action(path) => Promise<object|null>`: a POST with no body and no Content-Type, the way Delete and Undo were sent in the live check.
  - `api.softDelete(g, ref, { undo = false } = {}) => Promise<null>`, through `g.action`.
    - `ref` is `{ kind: 'chat', userId, chatId, id }`, or `{ kind: 'channel', teamId, channelId, id, postId? }` (`postId` for a reply).
    - The paths are the design's table; with `undo`, they end in `undoSoftDelete`.
  - `api.chatMessage(g, chatId, id) => Promise<message>`: `GET /chats/{chatId}/messages/{id}`.
  - `api.replyWithQuote(g, chatId, quotedId, content, mentions?) => Promise<message>`.
    - The body is `{ messageIds: [quotedId], replyMessage: { body: { contentType: 'html', content }, mentions } }`.
    - `mentions` is there only when non-empty.
  - `api.replyToPost(g, teamId, channelId, postId, content, attachments?)`: `attachments` goes in the body only when given.

- [ ] **Step 1: Write the failing tests.** In `graph.test.js`:

```js
test('action posts with no body', async () => {
  const fetch = fakeFetch([new Response(null, { status: 204 })]);
  const g = createGraph({ tokens: tokens(), fetch });
  assert.strictEqual(await g.action('/x/softDelete'), null);
  const { method, body, headers } = fetch.calls[0].init;
  assert.deepStrictEqual([method, body, headers['Content-Type']], ['POST', undefined, undefined]);
});
```

In `api.test.js`, add `action: rec('ACTION')` to `fakeG`, then:

```js
test('softDelete and undo: chat, post and reply paths, no body', async () => {
  const g = fakeG(() => null);
  const C = '19:c@thread.tacv2', CE = '19%3Ac%40thread.tacv2';
  await api.softDelete(g, { kind: 'chat', userId: 'me-id', chatId: CHAT, id: '171' });
  await api.softDelete(g, { kind: 'chat', userId: 'me-id', chatId: CHAT, id: '171' }, { undo: true });
  await api.softDelete(g, { kind: 'channel', teamId: 'T', channelId: C, id: '172' });
  await api.softDelete(g, { kind: 'channel', teamId: 'T', channelId: C, id: '173', postId: '172' }, { undo: true });
  assert.deepStrictEqual(g.calls.map((c) => [c.method, c.path, c.body]), [
    ['ACTION', `/users/me-id/chats/${ENC}/messages/171/softDelete`, undefined],
    ['ACTION', `/users/me-id/chats/${ENC}/messages/171/undoSoftDelete`, undefined],
    ['ACTION', `/teams/T/channels/${CE}/messages/172/softDelete`, undefined],
    ['ACTION', `/teams/T/channels/${CE}/messages/172/replies/173/undoSoftDelete`, undefined],
  ]);
});

test('one chat message; a quote reply in a chat; a channel reply with attachments', async () => {
  const g = fakeG(() => ({ id: 'n' }));
  const ref = [{ id: '173', contentType: 'messageReference', content: '{}' }];
  await api.chatMessage(g, CHAT, '171');
  await api.replyWithQuote(g, CHAT, '171', 'hi', [{ id: 0, mentionText: 'Ben' }]);
  await api.replyWithQuote(g, CHAT, '171', 'hi');
  await api.replyToPost(g, 'T', '19:c@thread.tacv2', '172', 'r', ref);
  assert.deepStrictEqual(g.calls.map((c) => [c.method, c.path, c.body]), [
    ['GET', `/chats/${ENC}/messages/171`, undefined],
    ['POST', `/chats/${ENC}/messages/replyWithQuote`, { messageIds: ['171'], replyMessage: { body: { contentType: 'html', content: 'hi' }, mentions: [{ id: 0, mentionText: 'Ben' }] } }],
    ['POST', `/chats/${ENC}/messages/replyWithQuote`, { messageIds: ['171'], replyMessage: { body: { contentType: 'html', content: 'hi' } } }],
    ['POST', '/teams/T/channels/19%3Ac%40thread.tacv2/messages/172/replies', { body: { contentType: 'html', content: 'r' }, attachments: ref }],
  ]);
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/graph.test.js test/api.test.js`. Expected: FAIL with `g.action is not a function` and `api.softDelete is not a function`.
- [ ] **Step 3: Implement.** In `graph.js`, add `action: (p) => request('POST', p)`. In `api.js`, export the three new functions and give `replyToPost` its `attachments`.
- [ ] **Step 4: Run them again.** Expected: PASS, including the old `sending bodies are html` (no `attachments` key when none are given).
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/graph.js parts/teams/src/api.js parts/teams/test/graph.test.js parts/teams/test/api.test.js
git commit -m "Teams: Graph calls to delete, undo, read one chat message and quote"
```

### Task 2: Live check, a quote and a delete through chirp's own calls

The controller runs this task itself, not a subagent: each Graph write here needs Sean's go at the time.

**Files:**
- Modify: `parts/teams/docs/notes/101-design.md` ("Live checks")
- A throwaway script outside the repo: `/tmp/chirp-live/quote.js`

- [ ] **Step 1: Ask Sean, and wait for his go.** He picks:
  - a regular chat (not his self chat);
  - the message in it to quote;
  - the reply's text;
  - whom the reply @mentions (he may name himself).
- [ ] **Step 2: Write the script.**
  - It requires the worktree's `parts/teams/src/tokenStore.js`, `graph.js`, `api.js` and `html.js`.
  - It signs in: `const tokens = createTokenStore({ file: <the path in Sean's teams.signIn.tokenFile setting>, fetch })` and `const g = createGraph({ tokens, fetch })`.
  - It sends: `const b = withMentions(text, picks)`, then `const r = await api.replyWithQuote(g, chatId, quotedId, b.html, b.mentions)`.
  - It prints only `r.id`, `r.body.content`, and each attachment's `id` and `contentType`. Never a token.
- [ ] **Step 3: Run it.** Expected: the body starts `<attachment id="{quotedId}"></attachment>` and there is a `messageReference` attachment. Sean then looks in Teams for a quote card with the sender, time and text, and the @mention lit. **If Teams shows no card, the build stops here and Sean decides what chats get.**
- [ ] **Step 4: Delete the reply, with Sean's go.** Run `api.softDelete(g, { kind: 'chat', userId: (await api.me(g)).id, chatId, id: r.id })`, which goes out through `g.action` with no body. Expected: `null` (204). `api.chatMessage(g, chatId, r.id)` then shows `deletedDateTime` set.
- [ ] **Step 5: Record and commit.**
  - In note 101's "Live checks", add the date, what Teams showed, and that both checks went through chirp's own calls.
  - Empty its "Still to check".
  - Delete `/tmp/chirp-live/`.

```bash
git add parts/teams/docs/notes/101-design.md
git commit -m "Note 101: quote and delete checked live through chirp's own calls"
```

### Task 3: Teams' quote form, read and built

**Files:**
- Create: `parts/teams/src/quotes.js`, `parts/teams/test/quotes.test.js`
- Modify: `parts/teams/src/html.js`, `parts/teams/test/html.test.js`

**Interfaces:**
- Produces:
  - `html.textWithoutQuote(html) => string`: `htmlToText`, after removing every `<attachment …>…</attachment>` (and a self-closing `<attachment …/>`) and every `<blockquote itemtype="http://schema.skype.com/Reply" …>…</blockquote>`.
  - `quotes.QUOTE_PREVIEW_CHARS = 120`.
  - `quotes.timeOfId(id, now = Date.now()) => string|null`: the ISO time if `id` is 13 digits that, read as milliseconds, fall between 2017-01-01T00:00:00Z and one day after `now`; otherwise `null`.
  - `quotes.quoteOf(m, now = Date.now()) => { id, from, time, text } | null`. It reads Teams' form only:
    - `m.body.content` holds a `<attachment id="X">`, and `m.attachments` holds a `messageReference` item with id `X` whose `content` parses as JSON.
    - `from` is `messageSender.user.displayName`, else `messageSender.application.displayName`, else `''`.
    - `text` is `messagePreview || ''`, and `time` is `timeOfId(X, now)`.
  - `quotes.quoteAttachment(quoted, tenantId) => { id, contentType: 'messageReference', content }`. `content` is `JSON.stringify({ messageId, messagePreview, messageSender })`:
    - `messagePreview` is `textWithoutQuote` of the quoted body, with runs of whitespace made one space, trimmed and cut to 120 characters.
    - `messageSender` is `{ application: null, device: null, user: { userIdentityType: 'aadUser', tenantId: from.user.tenantId || tenantId, id, displayName } }`.
    - For a message from an app, it is `{ application: from.application, device: null, user: null }`.
  - `quotes.quoteBody(quotedId, html) => string`: `<attachment id="{quotedId}"></attachment><p>{html}</p>`, with the id escaped for an attribute.

- [ ] **Step 1: Write the failing tests.** In `html.test.js`:

```js
test('a body\'s text without its quote: Teams\' form and the older blockquote', () => {
  assert.strictEqual(textWithoutQuote('<attachment id="171"></attachment><p>my answer</p>'), 'my answer');
  assert.strictEqual(textWithoutQuote('<blockquote itemtype="http://schema.skype.com/Reply" itemid="171"><strong>Ben</strong><p>the question</p></blockquote><p>my answer</p>'), 'my answer');
  const plain = '<blockquote><p>a plain quote</p></blockquote>mine';
  assert.strictEqual(textWithoutQuote(plain), htmlToText(plain), 'other blockquotes stay text');
});
```

In `quotes.test.js` (new):

```js
'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { quoteOf, quoteAttachment, quoteBody, timeOfId, QUOTE_PREVIEW_CHARS } = require('../src/quotes');

const NOW = Date.parse('2026-12-01T12:00:00Z');
const ref = (id, content) => ({ id, contentType: 'messageReference', content: JSON.stringify(content) });
const JORDAN = { application: null, device: null, user: { userIdentityType: 'aadUser', tenantId: 'tid', id: 'u-j', displayName: 'Jordan Lee' } };

test('a quote in Teams\' form: sender, time from its id, text', () => {
  const m = { id: '1794954742774', body: { content: '<attachment id="1794953943369"></attachment><p>@Jordan I\'m out</p>' },
    attachments: [ref('1794953943369', { messageId: '1794953943369', messagePreview: 'are you all ok to have a meeting?', messageSender: JORDAN })] };
  assert.deepStrictEqual(quoteOf(m, NOW), { id: '1794953943369', from: 'Jordan Lee', time: new Date(1794953943369).toISOString(), text: 'are you all ok to have a meeting?' });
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
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/quotes.test.js test/html.test.js`. Expected: FAIL with `Cannot find module '../src/quotes'` and `textWithoutQuote is not a function`.
- [ ] **Step 3: Implement** `textWithoutQuote` in `html.js`, then `src/quotes.js` with the interface above.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/quotes.js parts/teams/src/html.js parts/teams/test/quotes.test.js parts/teams/test/html.test.js
git commit -m "Teams: read and build quotes in Teams' own form"
```

### Task 4: The sender: quotes, and Delete and Undo with one retry

**Files:**
- Modify: `parts/teams/src/sender.js`
- Test: `parts/teams/test/sender.test.js`

**Interfaces:**
- Consumes:
  - from Task 1: `api.replyWithQuote`, `api.replyToPost(…, attachments)`, `api.softDelete`;
  - from Task 3: `quoteAttachment`, `quoteBody`, `textWithoutQuote`.
- Produces:
  - `createSender({ api, g, meId, tenantId, now, sleep })`. `tenantId` is new: it is Sean's tenant, used when a quoted sender has none.
  - `send(target, text, { since, mentions, quote })`. `quote` is chirp's copy of the quoted Graph message, given only for `chat` and `reply` targets.
    - A chat goes through `api.replyWithQuote(g, chatId, quote.id, html, mentions)`.
    - A reply goes through `api.replyToPost(g, teamId, channelId, postId, quoteBody(quote.id, html), [quoteAttachment(quote, tenantId)])`.
    - Without `quote`, the calls are exactly as today: the `targets` test still sees no sixth argument.
    - On every send, the check for whether a message went out compares `textWithoutQuote(m.body.content)` with the typed text.
  - `softDelete(ref, { undo = false } = {})` calls `api.softDelete(g, ref, { undo })`, always with the options object, and returns one of `{ ok: true }`, `{ ok: false, refused: status }` or `{ ok: false, unknown: true }`.
    - A 429 or 503 waits `retryAfterMs` (else `RETRY_AFTER_DEFAULT_MS`) and tries once more.
    - After that, any `GraphError` under 500 is `refused` with its status.
    - A timeout, `Offline`, a 5xx or any other error is `unknown`.

- [ ] **Step 1: Write the failing tests.** In `sender.test.js`:
  - `fakeApi` gains `replyWithQuote: rec('replyWithQuote', o.send || (async () => ({ id: 'n' })))` and `softDelete: rec('softDelete', o.softDelete || (async () => null))`.
  - The `sender` helper passes `tenantId: 'tid'`.

```js
const QUOTED = { id: '171', createdDateTime: '2026-11-18T15:00:00Z', from: { user: { id: 'b', displayName: 'Ben Carter' } }, body: { content: '<p>the question</p>' } };

test('a quote in a chat goes through replyWithQuote, with its mentions', async () => {
  const api = fakeApi({});
  await sender(api).send(CHAT, '@Ben Carter yes', { quote: QUOTED, mentions: [{ name: 'Ben Carter', userId: 'b' }] });
  assert.deepStrictEqual(api.calls, [['replyWithQuote', 'c1', '171', '<at id="0">Ben Carter</at> yes',
    [{ id: 0, mentionText: 'Ben Carter', mentioned: { user: { id: 'b', displayName: 'Ben Carter', userIdentityType: 'aadUser' } } }]]]);
});

test('a quote in a channel reply: Teams\' form built here, the text escaped', async () => {
  const api = fakeApi({});
  await sender(api).send({ kind: 'reply', teamId: 'T', channelId: 'C', postId: 'P' }, 'a <b> b', { quote: QUOTED });
  const [name, t, c, p, body, attachments] = api.calls[0];
  assert.deepStrictEqual([name, t, c, p, body], ['replyToPost', 'T', 'C', 'P', '<attachment id="171"></attachment><p>a &lt;b&gt; b</p>']);
  const content = JSON.parse(attachments[0].content);
  assert.deepStrictEqual([attachments.length, attachments[0].contentType, content.messagePreview, content.messageSender.user.tenantId], [1, 'messageReference', 'the question', 'tid']);
});

test('a quote whose send timed out is found by its text, the quote aside', async () => {
  const api = fakeApi({ send: async () => { throw new GraphTimeout(); }, list: async () => ({ messages: [own('q', NOW, '<attachment id="171"></attachment><p>yes</p>')] }) });
  const r = await sender(api).send(CHAT, 'yes', { quote: QUOTED });
  assert.deepStrictEqual([r.ok, r.message.id], [true, 'q']);
});

const REF = { kind: 'chat', userId: 'me', chatId: 'c1', id: '171' };
test('softDelete: done; a 429 waits as told and tries once more; undo', async () => {
  let n = 0; const slept = [];
  const api = fakeApi({ softDelete: async () => { if (n++ === 0) throw new GraphError(429, 'x', 'slow', 7000); return null; } });
  assert.deepStrictEqual(await sender(api, slept).softDelete(REF), { ok: true });
  assert.deepStrictEqual([slept, api.calls], [[7000], [['softDelete', REF, { undo: false }], ['softDelete', REF, { undo: false }]]]);
  await sender(api).softDelete(REF, { undo: true });
  assert.deepStrictEqual(api.calls.at(-1), ['softDelete', REF, { undo: true }]);
});

test('softDelete: a 503 without Retry-After waits 5 s; refusals and unknown outcomes say which', async () => {
  let n = 0; const slept = [];
  const busy = fakeApi({ softDelete: async () => { if (n++ === 0) throw new GraphError(503, 'x', 'busy', null); return null; } });
  assert.deepStrictEqual([await sender(busy, slept).softDelete(REF), slept], [{ ok: true }, [5000]]);
  const always = (e) => fakeApi({ softDelete: async () => { throw e; } });
  assert.deepStrictEqual(await sender(always(new GraphError(403, 'Forbidden', 'no'))).softDelete(REF), { ok: false, refused: 403 });
  assert.deepStrictEqual(await sender(always(new GraphError(429, 'x', 'slow', 0))).softDelete(REF), { ok: false, refused: 429 }, 'after its one retry');
  for (const e of [new GraphTimeout(), new Offline(), new GraphError(500, 'x', 'boom'), new GraphError(503, 'x', 'busy', 0)]) {
    assert.deepStrictEqual(await sender(always(e)).softDelete(REF), { ok: false, unknown: true }, e.message);
  }
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/sender.test.js`. Expected: FAIL: `replyWithQuote` is never called, and `softDelete is not a function`.
- [ ] **Step 3: Implement** the interface above in `sender.js`, sharing its `unknown` test and Retry-After wait with `send`.
- [ ] **Step 4: Run them again.** Expected: PASS, the old tests too.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/sender.js parts/teams/test/sender.test.js
git commit -m "Teams: the sender sends quotes, and deletes and restores with one retry"
```

### Task 5: The file and the sidebar

**Files:**
- Modify: `parts/teams/src/mirror.js`, `parts/teams/src/model.js`
- Test: `parts/teams/test/mirror.test.js`, `parts/teams/test/model.test.js`

**Interfaces:**
- Consumes: `quoteOf` (Task 3).
- Produces:
  - The files write every real message they're given; the tab decides which deleted ones it holds.
    - A deleted message is its header line and `  [deleted]`.
    - Any other message is its header line, `Subject:`, then the quote line `  > {from} (id {quote id}): {text}` (each part through `oneLine`), then the text as today.
  - `previewLine` and `tooltipText` read `This message has been deleted.` when `lastMessagePreview.isDeleted` is set.

- [ ] **Step 1: Write the failing tests.** In `mirror.test.js`, the expected text of `chat file matches the design format` now ends:

```
[2026-11-17 14:32] Sean Ahn (id 1794954742774):
  @Jordan I'm out, so I can't make the 5 pm today. Go ahead without me.

[2026-11-17 14:41] Gone (id y):
  [deleted]
```

Add:

```js
test('a quote is one line above the text; a deleted post keeps its replies', () => {
  const dir = mk(); const m = createMirror({ dir });
  const quoted = { id: '1794953943369', contentType: 'messageReference', content: JSON.stringify({ messageId: '1794953943369',
    messagePreview: 'are you all ok to have a meeting about the Testing framework at 5 pm PT today?\n(second line)',
    messageSender: { application: null, device: null, user: { id: 'u-j', displayName: 'Jordan Lee' } } }) };
  const p = m.write(CHAT, [msg('1794954742774', 'Sean Ahn', local(2026, 11, 17, 14, 32),
    '<attachment id="1794953943369"></attachment><p>@Jordan I&#39;m out, so I can&#39;t make the 5 pm today. Go ahead without me.</p>', { attachments: [quoted] })]);
  assert.ok(fs.readFileSync(p, 'utf8').endsWith(`[2026-11-17 14:32] Sean Ahn (id 1794954742774):
  > Jordan Lee (id 1794953943369): are you all ok to have a meeting about the Testing framework at 5 pm PT today? (second line)
  @Jordan I'm out, so I can't make the 5 pm today. Go ahead without me.
`));
  const conv = { kind: 'channel', id: '19:Xq7T@thread.tacv2', teamId: 'T1', team: 'Product Team', name: 'chirp-test' };
  const c = m.write(conv, [Object.assign(msg('100', 'Ann', local(2026, 11, 18, 9, 0), '', { subject: 'Release', deletedDateTime: local(2026, 11, 18, 9, 30) }),
    { replies: [msg('101', 'Bob', local(2026, 11, 18, 9, 5), 'still here')] })]);
  assert.ok(fs.readFileSync(c, 'utf8').endsWith(`[2026-11-18 09:00] Ann (id 100):
  [deleted]
    [2026-11-18 09:05] Bob (id 101):
      still here
`));
});
```

In `model.test.js`:

```js
test('a deleted last message reads as deleted, in the preview and the tooltip', () => {
  const del = (from) => Object.assign(msg('1', from, 'x', ''), { isDeleted: true });
  assert.strictEqual(M.previewLine({ lastMessagePreview: del(ME) }, ME), 'You: This message has been deleted.');
  assert.strictEqual(M.previewLine({ lastMessagePreview: del('b') }, ME), 'Ben: This message has been deleted.');
  assert.strictEqual(M.chatRow({ id: 'c', chatType: 'group', members: group.members, lastMessagePreview: del('b') }, ME).tooltip, 'Ben Carter: This message has been deleted.');
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/mirror.test.js test/model.test.js`. Expected: FAIL: the Gone block and the quote line are missing, and the preview is `Ben: `.
- [ ] **Step 3: Implement.**
  - `mirror.js` filters system events only, and `block()` writes as in the interface above.
  - `model.js` uses the deleted text in both functions.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/mirror.js parts/teams/src/model.js parts/teams/test/mirror.test.js parts/teams/test/model.test.js
git commit -m "Teams: files mark deleted messages and quotes; the sidebar says a last message was deleted"
```

### Task 6: The host holds the deleted messages that show, and tells the page what each message is

**Files:**
- Create: `parts/teams/src/deletions.js`, `parts/teams/test/deletions.test.js`
- Modify: `parts/teams/src/conversation.js`
- Test: `parts/teams/test/host.test.js` (replace the two tests under `// ---- deletions`)

**Interfaces:**
- Consumes: `quoteOf` (Task 3).
- Produces:
  - `deletions.hasSender(m) => boolean`: true when there is `m.from.user` or `m.from.application`.
  - `deletions.keepShown(m, held?) => message | null` returns the copy the tab holds, or `null` when the message stays hidden. `held` is the tab's copy, if it has one.
    - A system event: `null`.
    - Replies (when `m.replies` is an array) go through the same rule, each with the held copy's reply of the same id, and come out oldest first.
    - A deleted copy with no sender takes `held.from` when `held` has a sender.
    - With `held`, the message is always kept.
    - Without `held`, it is kept when it isn't deleted, when it has a sender, or when it is a post with a reply that isn't deleted.
  - `viewMessage(m, …)` adds three fields:
    - `deleted: boolean`;
    - `quote: quoteOf(m)` (or `null`);
    - `link: boolean`, true for an https `webUrl`.
  - A deleted message's view has `html: ''`, `reactions: []`, `attachments: []`, `subject: null`, `edited: false` and `quote: null`.
  - `Conversations.view(tab, m, meId)`, which returns `viewMessage(m, meId, this.namer(tab))`, is the only place views are made. Every existing call site uses it.
  - The page no longer gets `removed`.

- [ ] **Step 1: Write the failing tests.** `deletions.test.js` (new):

```js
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
```

In `host.test.js`, replace `a message deleted in Teams leaves the tab and the file` and `a deleted channel post leaves the tab` with:

```js
test('a message deleted in Teams stays in the tab and the file, marked, with the sender chirp held', async () => {
  ui.focused = true; ui.panels.length = 0;
  const h = start(chatWorld()); ui.resolveSidebar(); await settle();
  const panel = await openTab(h, PLAT);
  h.world.messages[PLAT][0] = Object.assign({}, h.world.messages[PLAT][0], { deletedDateTime: '2026-11-17T11:30:00Z', body: { content: '' }, from: null });
  await h.api.conversations.poll('chat:' + PLAT);
  const last = panel.webview.posted.filter((x) => x.type === 'messages').at(-1).messages;
  assert.deepStrictEqual(last.map((x) => [x.id, x.deleted, x.from, x.html]), [['m2', true, 'Ben Carter', '']]);
  assert.ok(!panel.webview.posted.some((x) => x.type === 'removed'));
  assert.ok(/Ben Carter \(id m2\):\n  \[deleted\]/.test(fs.readFileSync(path.join(h.dir, '.chirp', 'current.teams'), 'utf8')));
});

test('opening a channel: sender-less deleted posts stay hidden unless a reply is still there', async () => {
  ui.focused = true; ui.panels.length = 0;
  const w = channelWorld();
  w.posts[CHAN].push(msg('p0', 'b', '2026-11-18T08:00:00Z', '', { from: null, deletedDateTime: '2026-11-18T08:30:00Z', replies: [] }));
  Object.assign(w.posts[CHAN][1], { from: null, deletedDateTime: '2026-11-18T09:30:00Z', body: { content: '' } });   // p1, its replies still there
  const h = start(w); ui.resolveSidebar(); await settle();
  const panel = await openChannel(h);
  const msgs = panel.webview.posted.find((x) => x.type === 'messages').messages;
  assert.deepStrictEqual(msgs.map((x) => [x.id, x.deleted, x.from, x.replies.length]), [['p1', true, '', 2], ['p2', false, 'Ben Carter', 0]]);
});

test('the page gets a message\'s quote and whether it has a link', async () => {
  ui.focused = true; ui.panels.length = 0;
  const w = chatWorld();
  w.messages[PLAT][0] = msg('m2', 'b', '2026-11-17T11:00:00Z', '<attachment id="m1"></attachment><p>newer</p>', { webUrl: 'https://teams.microsoft.com/l/message/x/m2',
    attachments: [{ id: 'm1', contentType: 'messageReference', content: JSON.stringify({ messageId: 'm1', messagePreview: 'older', messageSender: { user: { id: 'me', displayName: 'Sean Ahn' } } }) }] });
  const h = start(w); ui.resolveSidebar(); await settle();
  const panel = await openTab(h, PLAT);
  const msgs = panel.webview.posted.find((x) => x.type === 'messages').messages;
  assert.deepStrictEqual(msgs.map((x) => [x.id, x.link, x.quote && x.quote.from, x.quote && x.quote.text]), [['m1', false, null, null], ['m2', true, 'Sean Ahn', 'older']]);
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/deletions.test.js test/host.test.js`. Expected: FAIL with `Cannot find module '../src/deletions'`. The new host tests fail: `removed` is posted, and `deleted`, `quote` and `link` are undefined.
- [ ] **Step 3: Implement** `src/deletions.js`, then change `conversation.js`:
  - `fetchPage` returns channel posts as `posts.filter(real).map((p) => Object.assign({}, p, { replies: p.replies || [] })).reverse()`. `tidyPost` and `shown` go. A post sent from the tab is held with `replies: []`.
  - `load` keeps `items.map((x) => keepShown(x)).filter(Boolean)`. `older` does the same over the items it doesn't hold yet.
  - `poll` runs each item through `keepShown(item, held)` before `keepMyReactions`. A held message is never removed, so the `removed` branch and message go.
  - `signature` adds each reply's `deletedDateTime`.
  - `viewMessage` gets the new fields. Add `view()` and use it everywhere.
- [ ] **Step 4: Run them again,** then the part: `make -C parts/teams test`. Expected: PASS. Nothing else posts `removed`.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/deletions.js parts/teams/src/conversation.js parts/teams/test/deletions.test.js parts/teams/test/host.test.js
git commit -m "Teams: deleted messages stay, marked, when someone deleted them; views carry quotes and links"
```

### Task 7: The host: Delete, Undo and Copy link

**Files:**
- Modify: `parts/teams/src/conversation.js`
- Test: `parts/teams/test/host.test.js`

**Interfaces:**
- Consumes:
  - from Task 1: `api.chatMessage` and `api.channelMessage`;
  - from Task 4: the sender's `softDelete`;
  - from Task 6: `keepShown` and `view`.
- Produces (Task 9 builds the page's side):
  - From the page: `{ type: 'delete', id, replyTo? }`, `{ type: 'undoDelete', id, replyTo? }` and `{ type: 'copyLink', id, replyTo? }`. `replyTo` is the post a channel reply is under.
  - To the page:
    - `messages` with the message as it now is (for a reply, its post);
    - `{ type: 'note', id, text }`;
    - `{ type: 'deleteOff', reason }`;
    - `{ type: 'copied', id }`.
  - `viewMessage(m, meId, nameOf, restoring = new Set(), postId = '')` adds `restoring: true` when the message is deleted and its key `postId + '/' + id` is in `restoring`. `view()` passes `tab.restoring`, and replies pass their post's id.

**Rules.** Keys are `(replyTo || '') + '/' + id`, as for reactions. All this state lives on the tab.

- **Queue.** Delete and Undo run one at a time per key, in `tab.deleting`, the way `tab.reacting` does. An Undo marks its key restoring (`tab.restoring`) as soon as it arrives, before it waits.
- **When they go ahead.**
  - Delete goes ahead only for a message the tab holds that is Sean's, isn't deleted, and isn't in a tab whose Delete is off (`tab.noDelete`).
  - Undo goes ahead only for a message of Sean's that the tab holds deleted, or one whose last change had an unknown outcome (`tab.unsure`). Otherwise its restoring mark is dropped and nothing is sent.
  - After each Graph call, nothing more happens if the tab has closed.
- **Delete's answers.**
  - Ok:
    - keep the copy from before the delete in `tab.beforeDelete`;
    - mark the held copy deleted (`deletedDateTime`: now);
    - hold `{ deleted: true, until: now + REACTION_SETTLE_MS }` in `tab.deleteHolds`;
    - send the message and rewrite the file.
  - Refused: send the message as it was, then a note.
    - A 403 in a channel: the note `chirp can't delete channel messages with this login.`, then `deleteOff` with the same reason, and set `tab.noDelete`.
    - Anything else: `Teams refused the delete (<status>).`
  - Unknown: drop the key's hold, add the key to `tab.unsure`, and send the no-answer note.
- **Undo's answers.**
  - Ok:
    - hold `{ deleted: false, until }`, which replaces the delete's hold, and take the key out of `unsure`;
    - fetch the message again: `api.chatMessage(g, chatId, id)`, or `api.channelMessage(g, teamId, channelId, id, postId)` for a post or a reply (no `postId` for a post). A fetch that fails counts as none;
    - the restored copy is the fetched one if it isn't deleted, else the copy from before the delete, else the held copy if it isn't deleted;
    - a post keeps its held replies;
    - with a restored copy: hold it, drop its restoring mark and its before-copy, send it, and rewrite the file;
    - with none, send nothing: the page keeps "Restoring…".
  - Refused: drop the restoring mark, send the message (still deleted), then `Teams refused to restore it (<status>).`
  - Unknown: drop the hold, add the key to `unsure`, and send the no-answer note. The restoring mark stays.
- **Polls.** `keepMyDeletes(tab, m)` runs after `keepMyReactions`, for the post and for each reply.
  - A hold ends when Graph agrees with it, or after 30 s. A restore hold that ends by time while Graph still says deleted adds the key to `unsure`.
  - While a delete hold lasts, a copy that isn't deleted gets the held `deletedDateTime`.
  - While a restore hold lasts, a deleted copy is replaced by the held copy if that isn't deleted. A post keeps the polled replies.
- **Sending after a poll.**
  - A held message is sent again when its signature changed, or when its key or one of its replies' keys is in `unsure`.
  - Before the views are made: a key in `unsure` leaves it and loses its restoring mark. A key whose copy isn't deleted loses its restoring mark too.
- **Copy link.** If the held message's `webUrl` is https, it goes to `vscode.env.clipboard.writeText` and the page gets `copied`. Otherwise nothing happens.

**The fake Graph** in `host.test.js` (`graph(world)`), before its 404, gains:
- softDelete and undoSoftDelete POSTs, on the chat path (`/users/me/chats/{chat}/messages/{id}/…`) and the channel post and reply paths:
  - they answer 204, setting or clearing `deletedDateTime` on that message in `world.messages` or `world.posts`;
  - while the message is deleted, its body is empty; undo puts the body back.
- `GET /chats/{chat}/messages/{id}`, which answers the message.
- `GET …/messages/{post}/replies/{id}`, which answers the reply, or 404 while it is deleted, as Graph did live.

- [ ] **Step 1: Write the failing tests** in `host.test.js`, after the deletions tests:

```js
// ---- More options: delete, undo, copy link
const delCalls = (h) => h.fetch.calls.filter((c) => /(softDelete|undoSoftDelete)$/.test(c.path)).map((c) => [c.path, c.body]);
const lastView = (panel, id) => panel.webview.posted.filter((x) => x.type === 'messages').flatMap((x) => x.messages).filter((x) => x.id === id).at(-1);
const notes = (panel) => panel.webview.posted.filter((x) => x.type === 'note');
const refuse = (re, status, method) => (p, init) => (re.test(p) && (!method || init.method === method) ? new Response(JSON.stringify({ error: { code: 'x', message: 'no' } }), { status }) : undefined);
const NO_ANSWER = "Teams didn't answer. The next check will show whether it went through.";
const NO_CHANNEL = "chirp can't delete channel messages with this login.";
async function chatTab() { ui.focused = true; ui.panels.length = 0; const h = start(chatWorld()); ui.resolveSidebar(); await settle(); return { h, panel: await openTab(h, PLAT) }; }

test('Delete, then Undo, on a chat message of mine', async () => {
  const { h, panel } = await chatTab();
  const file = () => fs.readFileSync(path.join(h.dir, '.chirp', 'current.teams'), 'utf8');
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  assert.deepStrictEqual(delCalls(h), [[`/users/me/chats/${PLAT}/messages/m1/softDelete`, undefined]], 'no body, as in the live check');
  assert.deepStrictEqual([lastView(panel, 'm1').deleted, lastView(panel, 'm1').mine], [true, true]);
  assert.ok(/Sean Ahn \(id m1\):\n  \[deleted\]/.test(file()));
  panel.webview._receive({ type: 'undoDelete', id: 'm1' }); await settle();
  assert.strictEqual(delCalls(h)[1][0], `/users/me/chats/${PLAT}/messages/m1/undoSoftDelete`);
  assert.ok(h.fetch.calls.some((c) => c.method === 'GET' && c.path === `/chats/${PLAT}/messages/m1`), 'fetched again');
  const v = lastView(panel, 'm1');
  assert.deepStrictEqual([v.deleted, v.html, v.restoring], [false, 'older', false]);
  assert.ok(file().includes('  older'));
});

test('only my own messages, and each change once', async () => {
  const { h, panel } = await chatTab();
  for (const id of ['m2', 'nope', 'm1', 'm1']) panel.webview._receive({ type: 'delete', id });   // Ben's, unknown, mine twice
  await settle();
  assert.deepStrictEqual(delCalls(h).map((c) => c[0]), [`/users/me/chats/${PLAT}/messages/m1/softDelete`]);
  panel.webview._receive({ type: 'undoDelete', id: 'm1' }); panel.webview._receive({ type: 'undoDelete', id: 'm1' }); await settle();
  assert.strictEqual(delCalls(h).filter((c) => c[0].endsWith('undoSoftDelete')).length, 1, 'a second Undo finds nothing deleted');
});

test('a message just sent can be deleted at once', async () => {
  const { h, panel } = await chatTab();
  panel.webview._receive({ type: 'send', text: 'oops', pendingId: 'p1' }); await settle();
  const id = panel.webview.posted.find((x) => x.type === 'sent').message.id;
  panel.webview._receive({ type: 'delete', id }); await settle();
  assert.deepStrictEqual(delCalls(h).map((c) => c[0]), [`/users/me/chats/${PLAT}/messages/${id}/softDelete`]);
});

test('Teams\' old answer in a poll keeps neither a delete nor an Undo from showing, for 30 s', async () => {
  const { h, panel } = await chatTab();
  const asItWas = () => JSON.parse(JSON.stringify(msg('m1', 'me', '2026-11-17T09:00:00Z', 'older')));
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  h.world.messages[PLAT][1] = asItWas();   // Teams' list hasn't caught up
  await h.api.conversations.poll('chat:' + PLAT);
  assert.strictEqual(lastView(panel, 'm1').deleted, true, 'still deleted');
  panel.webview._receive({ type: 'undoDelete', id: 'm1' }); await settle();
  h.world.messages[PLAT][1] = Object.assign(asItWas(), { deletedDateTime: '2026-11-17T12:00:00Z', body: { content: '' } });   // behind the other way
  await h.api.conversations.poll('chat:' + PLAT);
  assert.strictEqual(lastView(panel, 'm1').deleted, false, 'still restored');
  const realNow = Date.now; Date.now = () => realNow() + 31000;
  try { await h.api.conversations.poll('chat:' + PLAT); } finally { Date.now = realNow; }
  assert.strictEqual(lastView(panel, 'm1').deleted, true, 'after 30 s, Teams\' answer stands');
});

test('a refused channel delete: the reply comes back, Delete is off in the tab, the Undo behind it is dropped', async () => {
  ui.focused = true; ui.panels.length = 0;
  const h = start(channelWorld()); ui.resolveSidebar(); await settle();
  const panel = await openChannel(h);
  h.world.fail = refuse(/\/softDelete$/, 403);
  const before = panel.webview.posted.length;
  panel.webview._receive({ type: 'delete', id: 'r2', replyTo: 'p1' });
  panel.webview._receive({ type: 'undoDelete', id: 'r2', replyTo: 'p1' }); await settle();
  assert.deepStrictEqual(delCalls(h).map((c) => c[0]), [`/teams/${TEAM}/channels/${CHAN}/messages/p1/replies/r2/softDelete`]);
  const after = panel.webview.posted.slice(before);
  assert.deepStrictEqual(after.map((x) => x.type), ['messages', 'note', 'deleteOff']);
  assert.strictEqual(after[0].messages[0].replies.find((r) => r.id === 'r2').deleted, false);
  assert.deepStrictEqual([after[1], after[2]], [{ type: 'note', id: 'r2', text: NO_CHANNEL }, { type: 'deleteOff', reason: NO_CHANNEL }]);
  delete h.world.fail;
  panel.webview._receive({ type: 'delete', id: 'r2', replyTo: 'p1' }); await settle();
  assert.strictEqual(delCalls(h).length, 1, 'no more deletes from this tab');
});

test('Delete and Undo on my channel post and on my reply go to their own paths; a deleted post keeps its replies', async () => {
  ui.focused = true; ui.panels.length = 0;
  const w = channelWorld();
  w.posts[CHAN].unshift(msg('p3', 'me', '2026-11-18T11:00:00Z', 'mine', { replies: [msg('r5', 'b', '2026-11-18T11:05:00Z', 'answer')] }));
  const h = start(w); ui.resolveSidebar(); await settle();
  const panel = await openChannel(h);
  panel.webview._receive({ type: 'delete', id: 'p3' }); await settle();
  assert.deepStrictEqual([lastView(panel, 'p3').deleted, lastView(panel, 'p3').replies.map((r) => r.id)], [true, ['r5']]);
  panel.webview._receive({ type: 'delete', id: 'r2', replyTo: 'p1' }); await settle();
  panel.webview._receive({ type: 'undoDelete', id: 'r2', replyTo: 'p1' }); await settle();
  const base = `/teams/${TEAM}/channels/${CHAN}/messages`;
  assert.deepStrictEqual(delCalls(h).map((c) => c[0]), [`${base}/p3/softDelete`, `${base}/p1/replies/r2/softDelete`, `${base}/p1/replies/r2/undoSoftDelete`]);
  assert.ok(h.fetch.calls.some((c) => c.method === 'GET' && c.path === `${base}/p1/replies/r2`));
  assert.deepStrictEqual(lastView(panel, 'p1').replies.find((r) => r.id === 'r2').html, 'reply two');
});

test('a refused delete, and a refused Undo, say so with the status', async () => {
  const { h, panel } = await chatTab();
  h.world.fail = refuse(/\/softDelete$/, 400);
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  assert.deepStrictEqual([notes(panel).at(-1).text, lastView(panel, 'm1').deleted], ['Teams refused the delete (400).', false]);
  h.world.fail = refuse(/undoSoftDelete$/, 403);
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  panel.webview._receive({ type: 'undoDelete', id: 'm1' }); await settle();
  assert.deepStrictEqual(notes(panel).at(-1), { type: 'note', id: 'm1', text: 'Teams refused to restore it (403).' });
  assert.deepStrictEqual([lastView(panel, 'm1').deleted, lastView(panel, 'm1').restoring], [true, false]);
  assert.ok(!panel.webview.posted.some((x) => x.type === 'deleteOff'), 'a refusal in a chat leaves Delete on');
});

test('no answer from Teams: a note, then the next poll sends the message as Teams has it', async () => {
  const { h, panel } = await chatTab();
  h.world.fail = refuse(/\/softDelete$/, 504);
  const before = panel.webview.posted.length;
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  assert.deepStrictEqual(panel.webview.posted.slice(before), [{ type: 'note', id: 'm1', text: NO_ANSWER }], 'the page keeps its deleted look');
  const mark = panel.webview.posted.length;
  await h.api.conversations.poll('chat:' + PLAT);
  assert.deepStrictEqual(panel.webview.posted.slice(mark).flatMap((x) => x.messages || []).map((x) => [x.id, x.deleted]), [['m1', false]], 'sent though it matches chirp\'s copy');
  const again = panel.webview.posted.length;
  await h.api.conversations.poll('chat:' + PLAT);
  assert.strictEqual(panel.webview.posted.length, again, 'once');
});

test('an Undo whose fetch fails puts back the copy from before the delete', async () => {
  const { h, panel } = await chatTab();
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  h.world.fail = refuse(new RegExp(`^/chats/${PLAT.replace(/[.]/g, '\\.')}/messages/m1$`), 500, 'GET');
  panel.webview._receive({ type: 'undoDelete', id: 'm1' }); await settle();
  assert.deepStrictEqual([lastView(panel, 'm1').deleted, lastView(panel, 'm1').html], [false, 'older']);
});

test('an Undo with nothing to put back yet: the page hears "restoring" until a poll brings the message back', async () => {
  const { h, panel } = await chatTab();
  const gone = (extra) => Object.assign(msg('m1', 'me', '2026-11-17T09:00:00Z', ''), { deletedDateTime: '2026-11-17T12:00:00Z' }, extra);
  h.world.messages[PLAT][1] = gone();   // deleted in Teams itself
  await h.api.conversations.poll('chat:' + PLAT);
  h.world.fail = (p, init) => (init.method === 'GET' && p === `/chats/${PLAT}/messages/m1` ? new Response(JSON.stringify(gone()), { status: 200 }) : undefined);
  panel.webview._receive({ type: 'undoDelete', id: 'm1' }); await settle();
  h.world.messages[PLAT][1] = gone({ lastModifiedDateTime: '2026-11-17T12:05:00Z' });
  await h.api.conversations.poll('chat:' + PLAT);
  assert.deepStrictEqual([lastView(panel, 'm1').deleted, lastView(panel, 'm1').restoring], [true, true]);
  h.world.messages[PLAT][1] = msg('m1', 'me', '2026-11-17T09:00:00Z', 'older', { lastModifiedDateTime: '2026-11-17T12:06:00Z' });
  await h.api.conversations.poll('chat:' + PLAT);
  const v = lastView(panel, 'm1');
  assert.deepStrictEqual([v.deleted, v.restoring, v.html], [false, false, 'older']);
});

test('a tab closed during a delete is left alone', async () => {
  const { h, panel } = await chatTab();
  let answer; h.world.fail = (p) => (/\/softDelete$/.test(p) ? new Promise((r) => { answer = r; }) : undefined);
  panel.webview._receive({ type: 'delete', id: 'm1' }); await settle();
  const file = await ui.commands['chirp.activeConversationFile']();
  panel.dispose();
  const mark = panel.webview.posted.length;
  answer(new Response(null, { status: 204 })); await settle();
  assert.ok(!fs.readFileSync(file, 'utf8').includes('[deleted]'), 'the file is not written again');
  assert.strictEqual(panel.webview.posted.length, mark, 'nothing is sent to a closed tab');
});

test('Copy link puts the message\'s Teams link on the clipboard; a message without one copies nothing', async () => {
  ui.focused = true; ui.panels.length = 0;
  const w = chatWorld(); w.messages[PLAT][0].webUrl = 'https://teams.microsoft.com/l/message/x/m2';
  const h = start(w); ui.resolveSidebar(); await settle();
  const panel = await openTab(h, PLAT);
  const n = ui.copied.length;
  panel.webview._receive({ type: 'copyLink', id: 'm2' }); panel.webview._receive({ type: 'copyLink', id: 'm1' }); await settle();
  assert.deepStrictEqual(ui.copied.slice(n), ['https://teams.microsoft.com/l/message/x/m2']);
  assert.deepStrictEqual(panel.webview.posted.filter((x) => x.type === 'copied'), [{ type: 'copied', id: 'm2' }]);
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/host.test.js`. Expected: the new tests FAIL, with no softDelete calls and no `note`, `deleteOff` or `copied`.
- [ ] **Step 3: Implement** the rules above in `conversation.js`.
  - `receive` routes the three new types.
  - Add a `locate(tab, id, replyTo) => { post, target, key } | null` helper, and use it in `reactNow` too, in place of its own lookup.
  - Extend the fake Graph as described.
- [ ] **Step 4: Run them again,** then the part: `make -C parts/teams test`. Expected: PASS.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/conversation.js parts/teams/test/host.test.js
git commit -m "Teams: delete and undo from the tab, held over stale polls; copy a message's link"
```

### Task 8: The host: Reply with quote

**Files:**
- Modify: `parts/teams/src/conversation.js`
- Test: `parts/teams/test/host.test.js`

**Interfaces:**
- Consumes: the sender's `send(…, { quote })` and `createSender({ …, tenantId })` (Task 4).
- Produces:
  - A `send` from the page may carry `quoteId` (a string).
  - The host looks for the quoted message in what it holds:
    - in a chat, by its id;
    - in a channel, only in the target post (the post itself or one of its replies);
    - for a new post, nowhere.
  - If it's missing or deleted: `{ type: 'failed', pendingId, error: 'Not sent: the quoted message is gone.', retryable: false }`. Nothing is sent, and no attempt is recorded.
  - Otherwise: `sender.send(target, text, { since, mentions, quote })`. `createSender` gets `tenantId: this.tenantId()`.

**The fake Graph** gains:
- `POST /chats/{chat}/messages/replyWithQuote`, which answers as Graph does: a message from 'me'.
  - Its body is `<attachment id="{quoted}"></attachment>` followed by the sent content.
  - Its `messageReference` attachment is built from the world's copy of the quoted message: its text as `messagePreview` and its sender as `messageSender.user`.
  - The fake unshifts it into `world.messages[chat]`.
- Channel POSTs keep `attachments` from the request body.

- [ ] **Step 1: Write the failing tests** in `host.test.js`:

```js
test('Reply with quote in a chat goes through replyWithQuote; the sent message carries the quote', async () => {
  const { h, panel } = await chatTab();
  panel.webview._receive({ type: 'send', text: 'yes', pendingId: 'p1', quoteId: 'm2' }); await settle();
  const post = h.fetch.calls.find((c) => c.method === 'POST' && c.path.endsWith('/replyWithQuote'));
  assert.deepStrictEqual(JSON.parse(post.body), { messageIds: ['m2'], replyMessage: { body: { contentType: 'html', content: 'yes' } } });
  const sent = panel.webview.posted.find((x) => x.type === 'sent').message;
  assert.deepStrictEqual([sent.quote.id, sent.quote.from], ['m2', 'Ben Carter']);
});

test('Reply with quote in a channel builds Teams\' form from chirp\'s copy', async () => {
  ui.focused = true; ui.panels.length = 0;
  const h = start(channelWorld()); ui.resolveSidebar(); await settle();
  const panel = await openChannel(h);
  panel.webview._receive({ type: 'send', text: 'agreed', pendingId: 'p1', target: { postId: 'p1' }, quoteId: 'r1' }); await settle();
  const body = JSON.parse(h.fetch.calls.find((c) => c.method === 'POST' && c.path.endsWith('/p1/replies')).body);
  assert.strictEqual(body.body.content, '<attachment id="r1"></attachment><p>agreed</p>');
  assert.deepStrictEqual(body.attachments.map((a) => { const c = JSON.parse(a.content); return [a.id, a.contentType, c.messagePreview, c.messageSender.user.displayName]; }),
    [['r1', 'messageReference', 'reply one', 'Ben Carter']]);
});

test('a quote of a message chirp no longer has, or holds deleted, or under another post, is not sent', async () => {
  const gone = { error: 'Not sent: the quoted message is gone.', retryable: false };
  const { h, panel } = await chatTab();
  panel.webview._receive({ type: 'send', text: 'a', pendingId: 'q1', quoteId: 'nope' }); await settle();
  h.world.messages[PLAT][0] = Object.assign({}, h.world.messages[PLAT][0], { deletedDateTime: '2026-11-17T11:30:00Z', body: { content: '' } });
  await h.api.conversations.poll('chat:' + PLAT);
  panel.webview._receive({ type: 'send', text: 'b', pendingId: 'q2', quoteId: 'm2' }); await settle();
  const failed = panel.webview.posted.filter((x) => x.type === 'failed');
  assert.deepStrictEqual(failed.map((x) => [x.pendingId, x.error, x.retryable]), [['q1', gone.error, false], ['q2', gone.error, false]]);
  assert.ok(!h.fetch.calls.some((c) => c.method === 'POST' && /\/messages(\/replyWithQuote)?$/.test(c.path)), 'nothing sent');
  ui.panels.length = 0;
  const h2 = start(channelWorld()); ui.resolveSidebar(); await settle();
  const ch = await openChannel(h2);
  ch.webview._receive({ type: 'send', text: 'c', pendingId: 'q3', target: { postId: 'p2' }, quoteId: 'r1' }); await settle();
  assert.deepStrictEqual(ch.webview.posted.filter((x) => x.type === 'failed').map((x) => x.error), [gone.error]);
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/host.test.js`. Expected: FAIL. The quote is ignored: a plain POST goes out, and no `failed` arrives.
- [ ] **Step 3: Implement** in `send()`, before the attempt bookkeeping, and extend the fake Graph.
- [ ] **Step 4: Run them again,** then `make -C parts/teams test`. Expected: PASS.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/src/conversation.js parts/teams/test/host.test.js
git commit -m "Teams: reply with quote, checked against chirp's own copy"
```

### Task 9: The page: ⋯, Delete with Undo, Copy link, and notes

**Files:**
- Modify: `parts/teams/media/conversation.js`, `parts/teams/media/conversation.css`
- Test: `parts/teams/test/conversationPage.test.js` (replace `removed messages leave the page`)

**Interfaces:**
- Consumes: the host's messages (Task 7), and the view fields `deleted`, `restoring`, `link` and `mine` (Tasks 6 and 7).
- Produces (for Task 10):
  - `views`: a Map of the last view of each chat message or channel post, kept by `put` and `sent`;
  - `viewFor(id, replyTo)`;
  - `update(id, replyTo, change)`: applies `change(view)` and redraws through `put`;
  - `menuItems(box)`: returns the items `{ label, run, disabled?, title?, danger? }` that `openMenu(box, button)` shows. Task 10 adds its item to the front.

**Behavior.**
- **The ⋯ button.** `reactBar` ends with `button.more-options` `⋯`, titled `More options`. A click opens `div.menu` on `body`, with a `button.item` per item:
  - `Copy link`, when the view has `link`;
  - `Delete` (class `danger`), on `mine`. Once the host has sent `deleteOff`, it is disabled, with the reason as its title.
  - With no items, nothing opens.
  - Opening the menu closes the emoji picker, and opening the picker closes the menu.
- **Where the menu goes:** the picker's rule, with width 200, height 8 + 28 per item and margin 4. It goes below ⋯ when it fits, else above, and always stays inside the window.
- **Keys and closing.**
  - The first enabled item starts selected (`selected`).
  - While the menu is open, keys go to it through a capturing keydown listener on the document. ↑/↓ move over enabled items and wrap, Enter picks, and Escape closes.
  - A mousedown outside the menu, or the list scrolling, closes it.
- **Picking.**
  - Delete: `update(id, replyTo, deleted look)` at once, then post `delete`.
  - Undo: `update(…, { restoring: true })`, then post `undoDelete`.
  - Copy link: post `copyLink`.
- **A deleted message.**
  - `.msg.deleted` holds its meta (sender, time) and a `.body` reading `This message has been deleted.`.
  - On Sean's own, the body continues with a space and `a.undo` `Undo`. While `restoring`, the body reads `Restoring…` instead.
  - It has no subject, reactions, attachments or hover bar.
  - A deleted post keeps its card, its replies and its reply box.
- **Messages from the host.**
  - `note {id, text}`: an `.error` on that message for 8 s. The reaction notes use the same code.
  - `copied {id}`: a `span.copied` reading `Link copied` in that message's meta, for 2 s.
  - `deleteOff {reason}`: kept for the menu.
  - The `removed` handler goes.
- **`sent`.**
  - A channel's new post becomes a card (`nodeFor`).
  - A sent reply leaves its pending box, and its card is redrawn from the post's view with the reply added, so the reply carries `data-reply-to`.
- **CSS.**
  - `.menu` looks like `.emoji-picker`: fixed, in widget colors, z-index 20.
  - `.menu .item` is a full-width row. Selected and hovered rows use the list's selection colors, `.danger` uses `--vscode-errorForeground`, and disabled rows are dimmed.
  - `.msg.deleted .body` is italic, in the description color. `.copied` is small, in the description color.

- [ ] **Step 1: Write the failing tests** in `conversationPage.test.js`. Replace `removed messages leave the page`, and add the tests below. These pages can't send (no `canSend`), so Task 10's `Reply with quote` never shows in them.

```js
// ---- More options
const more = (p, box) => { box.querySelector(':scope > .react-bar button.more-options').click(); return p.d.querySelector('body > .menu'); };
const labels = (menu) => [...menu.querySelectorAll('button.item')].map((b) => b.textContent);
const pick = (menu, label) => [...menu.querySelectorAll('button.item')].find((b) => b.textContent === label).click();
const kd = (p, k) => p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

test('⋯ is last on the hover bar; Copy link needs a link; Delete is on my own messages only', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { link: true }), m('2', { mine: true, from: 'Sean Ahn', link: true }), m('3', { mine: true })] });
  const [a, b, c] = p.d.querySelectorAll('.msg');
  const btn = a.querySelector(':scope > .react-bar').lastElementChild;
  assert.deepStrictEqual([btn.className, btn.textContent, btn.title], ['more-options', '⋯', 'More options']);
  assert.deepStrictEqual(labels(more(p, a)), ['Copy link']);
  assert.deepStrictEqual(labels(more(p, b)), ['Copy link', 'Delete']);
  assert.strictEqual(p.d.querySelector('.menu button.item.danger').textContent, 'Delete');
  assert.deepStrictEqual(labels(more(p, c)), ['Delete']);
  assert.strictEqual(p.d.querySelectorAll('.menu').length, 1, 'one menu at a time');
});

test('the menu: arrows move and wrap, Enter picks, Escape, a click elsewhere or scrolling closes it', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, link: true })] });
  const box = p.d.querySelector('.msg');
  const menu = more(p, box);
  assert.strictEqual(menu.querySelector('.selected').textContent, 'Copy link');
  kd(p, 'ArrowDown'); assert.strictEqual(menu.querySelector('.selected').textContent, 'Delete');
  kd(p, 'ArrowDown'); assert.strictEqual(menu.querySelector('.selected').textContent, 'Copy link', 'wraps');
  kd(p, 'Escape'); assert.strictEqual(p.d.querySelector('.menu'), null);
  more(p, box); p.d.body.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true }));
  assert.strictEqual(p.d.querySelector('.menu'), null, 'a click elsewhere');
  more(p, box); p.d.querySelector('.messages').dispatchEvent(new p.w.Event('scroll'));
  assert.strictEqual(p.d.querySelector('.menu'), null, 'scrolling');
  more(p, box); kd(p, 'Enter');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyLink', id: '1' });
  assert.strictEqual(p.d.querySelector('.menu'), null, 'a pick closes it');
});

test('Delete shows the deleted line at once and asks the host; Undo shows Restoring…; the host\'s answer replaces both', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, from: 'Sean Ahn', html: 'oops', reactions: [{ emoji: '👍', count: 1 }], attachments: [{ name: 'a.txt', url: 'https://example.com/a.txt' }] })] });
  pick(more(p, p.d.querySelector('.msg')), 'Delete');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'delete', id: '1' });
  const box = p.d.querySelector('.msg');
  assert.ok(box.classList.contains('deleted'));
  assert.strictEqual(box.querySelector('.body').textContent, 'This message has been deleted. Undo');
  assert.strictEqual(box.querySelector('.react-bar, .reactions, .attachments'), null);
  box.querySelector('.body a.undo').click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'undoDelete', id: '1' });
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, 'Restoring…');
  p.send({ type: 'messages', messages: [m('1', { mine: true, from: 'Sean Ahn', html: 'oops' })] });
  assert.strictEqual(p.d.querySelector('.msg .body').textContent, 'oops');
});

test('deleted messages from the host: others\' without Undo; a deleted post keeps its card, replies and reply box', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { deleted: true, html: '', from: '', replies: [m('r1', { deleted: true, html: '' }), m('r2', { mine: true, deleted: true, restoring: true, html: '' })] })] });
  const card = p.d.querySelector('.card');
  assert.deepStrictEqual([card.querySelector('.post .body').textContent, card.querySelector('.post .react-bar')], ['This message has been deleted.', null]);
  assert.deepStrictEqual([...card.querySelectorAll('.replies .msg .body')].map((b) => b.textContent), ['This message has been deleted.', 'Restoring…']);
  assert.ok(card.querySelector(':scope > .reply textarea'));
});

test('a refused delete on a reply: a note on it; after deleteOff, Delete is dimmed with the reason and skipped', () => {
  const p = page(); p.send(CINIT);
  const post = m('p1', { replies: [m('r1', { mine: true, from: 'Sean Ahn', html: 'mine', link: true })] });
  p.send({ type: 'messages', reset: true, messages: [post] });
  pick(more(p, p.d.querySelector('.replies .msg')), 'Delete');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'delete', id: 'r1', replyTo: 'p1' });
  const why = "chirp can't delete channel messages with this login.";
  p.send({ type: 'messages', messages: [post] }); p.send({ type: 'note', id: 'r1', text: why }); p.send({ type: 'deleteOff', reason: why });
  const reply = p.d.querySelector('.replies .msg');
  assert.deepStrictEqual([reply.classList.contains('deleted'), reply.querySelector('.error').textContent], [false, why]);
  const menu = more(p, reply);
  const del = [...menu.querySelectorAll('button.item')].find((b) => b.textContent === 'Delete');
  assert.deepStrictEqual([del.disabled, del.title], [true, why]);
  kd(p, 'ArrowDown'); assert.strictEqual(menu.querySelector('.selected').textContent, 'Copy link', 'arrows skip it');
});

test('Copy link asks the host, and "Link copied" shows on the message', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [m('1', { link: true })] });
  pick(more(p, p.d.querySelector('.msg')), 'Copy link');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyLink', id: '1' });
  p.send({ type: 'copied', id: '1' });
  assert.strictEqual(p.d.querySelector('.msg .meta .copied').textContent, 'Link copied');
});

test('a sent reply sits in its card, with its post; a sent post is a card', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [] })] });
  const box = p.d.querySelector('.card .reply textarea');
  box.value = 'oops'; box.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  p.send({ type: 'sent', pendingId: p.posted.find((x) => x.type === 'send').pendingId, message: m('r9', { mine: true, html: 'oops' }) });
  const reply = p.d.querySelector('.card .replies .msg');
  assert.deepStrictEqual([reply.dataset.id, reply.dataset.replyTo, p.d.querySelectorAll('.msg.pending').length], ['r9', 'p1', 0]);
  pick(more(p, reply), 'Delete');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'delete', id: 'r9', replyTo: 'p1' });
  const main = p.d.querySelector('.composer textarea'); main.value = 'post';
  main.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  p.send({ type: 'sent', pendingId: p.posted.filter((x) => x.type === 'send').at(-1).pendingId, message: m('p9', { mine: true, html: 'post', replies: [] }) });
  assert.ok(p.d.querySelector('.card[data-id="p9"] > .reply textarea'), 'with its reply box');
});

test('near the bottom the menu opens above ⋯, inside the window', () => {
  const p = emojiPage(); p.send(INIT);   // jsdom's window: 1024 × 768
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, link: true })] });
  const btn = p.d.querySelector('.msg .react-bar button.more-options');
  btn.getBoundingClientRect = () => ({ top: 740, bottom: 760, left: 990, right: 1014 });
  btn.click();
  const menu = p.d.querySelector('body > .menu');
  assert.deepStrictEqual([menu.style.top, menu.style.left], ['672px', '814px']);   // two items: 8 + 2 × 28 high
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/conversationPage.test.js`. Expected: the new tests FAIL, with no `button.more-options`.
- [ ] **Step 3: Implement** the behavior above in `media/conversation.js` and `media/conversation.css`.
- [ ] **Step 4: Run them again,** then `make -C parts/teams test`. Expected: PASS, the old page tests too (`pending replaced by sent`, `reply goes to its post id`).
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/media/conversation.js parts/teams/media/conversation.css parts/teams/test/conversationPage.test.js
git commit -m "Teams: the More options menu, Delete with Undo, Copy link and notes on the page"
```

### Task 10: The page: Reply with quote

**Files:**
- Modify: `parts/teams/media/conversation.js`, `parts/teams/media/conversation.css`
- Test: `parts/teams/test/conversationPage.test.js`

**Interfaces:**
- Consumes:
  - from Task 9: `menuItems`, `openMenu`, `viewFor` and `views`;
  - from Task 6: the view's `quote`;
  - from Task 8: the host's `send` with `quoteId`.
- Produces: nothing later tasks use.

**Behavior.**
- **The menu item.** `Reply with quote` is the menu's first item when the box it would use can send. In a chat, that's the box at the bottom. In a channel, it's the reply box of the message's post (`replyTo || id`). Otherwise the item is left out.
- **The card in a box.** Picking the item puts one `div.quote` card right above that box, replacing any card already there, and focuses the box. The card has:
  - `.quote-meta`, with `span.sender` and `span.time` (`when(time)`, empty when there's no time);
  - `.quote-text`: the message's body text, with runs of whitespace made one space, cut to 120;
  - `button.drop` `×`, titled `Remove quote`, which drops the card.
- **Sending.**
  - Enter with text sends `quoteId`, and keeps it for Retry. The pending message shows the card, and the box's card goes.
  - Enter with no text sends nothing, and the card stays.
- **Quotes in messages.** `messageEl` draws a view's `quote` as the same card (its text through the same cut), without ×, right above `.body`, on messages that aren't deleted.
- **CSS.** `.quote` gets a left border in `--vscode-textBlockQuote-border` and the background `--vscode-textBlockQuote-background`, with small padding and radius. `.quote-text` is clamped to two lines. `.msg .body blockquote` gets the same style.

- [ ] **Step 1: Write the failing tests** in `conversationPage.test.js`:

```js
test('the menu offers Reply with quote first where the box can send, and not where it can\'t', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { mine: true, link: true })] });
  assert.deepStrictEqual(labels(more(p, p.d.querySelector('.msg'))), ['Reply with quote', 'Copy link', 'Delete']);
  const q = page(); q.send(INIT);
  q.send({ type: 'messages', reset: true, messages: [m('1', { link: true })] });
  assert.deepStrictEqual(labels(more(q, q.d.querySelector('.msg'))), ['Copy link']);
});

test('Reply with quote: a card above the chat\'s box; × drops it; another quote replaces it', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: '<p>are you <b>all</b>\nok?</p>' }), m('2', { from: 'Mia Torres', html: 'x'.repeat(300) })] });
  const [a, b] = p.d.querySelectorAll('.msg');
  pick(more(p, a), 'Reply with quote');
  const ta = p.d.querySelector('.composer textarea'), card = p.d.querySelector('.composer > .quote');
  assert.strictEqual(card.nextElementSibling, ta, 'right above the box');
  assert.deepStrictEqual([card.querySelector('.sender').textContent, card.querySelector('.quote-text').textContent], ['Ben Carter', 'are you all ok?']);
  assert.ok(card.querySelector('.time').textContent.length > 0);
  assert.strictEqual(p.d.activeElement, ta);
  pick(more(p, b), 'Reply with quote');
  assert.strictEqual(p.d.querySelectorAll('.composer > .quote').length, 1, 'replaced, not added');
  assert.strictEqual(p.d.querySelector('.composer .quote-text').textContent, 'x'.repeat(120));
  p.d.querySelector('.composer .quote button.drop').click();
  assert.strictEqual(p.d.querySelector('.composer .quote'), null);
});

test('Enter sends the text with its quote; the pending message shows the card; Retry sends the quote again', () => {
  const p = page(); p.send(Object.assign({}, INIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('1', { html: 'the question' })] });
  pick(more(p, p.d.querySelector('.msg')), 'Reply with quote');
  key(p, 'Enter');
  assert.deepStrictEqual([p.posted.filter((x) => x.type === 'send').length, !!p.d.querySelector('.composer .quote')], [0, true], 'not without text; the card stays');
  p.d.querySelector('.composer textarea').value = 'yes'; key(p, 'Enter');
  const s = p.posted.filter((x) => x.type === 'send').at(-1);
  assert.deepStrictEqual([s.text, s.quoteId], ['yes', '1']);
  assert.strictEqual(p.d.querySelector('.msg.pending .quote .sender').textContent, 'Ben Carter');
  assert.strictEqual(p.d.querySelector('.composer .quote'), null, 'the box is clear again');
  p.send({ type: 'failed', pendingId: s.pendingId, error: 'Not sent (no answer from Teams)', retryable: true });
  p.d.querySelector('.msg.pending button.retry').click();
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'send').map((x) => x.quoteId), ['1', '1']);
  p.send({ type: 'failed', pendingId: s.pendingId, error: 'Not sent: the quoted message is gone.', retryable: false });
  assert.strictEqual(p.d.querySelectorAll('.msg.pending button.retry').length, 0);
});

test('in a channel the quote goes in the reply box of the post the message is under', () => {
  const p = page(); p.send(Object.assign({}, CINIT, { canSend: true }));
  p.send({ type: 'messages', reset: true, messages: [m('p1', { replies: [m('r1', { html: 'a reply' })] }), m('p2', { replies: [] })] });
  pick(more(p, p.d.querySelector('.replies .msg')), 'Reply with quote');
  const [c1, c2] = p.d.querySelectorAll('.card');
  const ta = c1.querySelector(':scope > .reply textarea');
  assert.ok(c1.querySelector(':scope > .reply > .quote'));
  ta.value = 'agreed'; ta.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  const s = p.posted.filter((x) => x.type === 'send').at(-1);
  assert.deepStrictEqual([s.target, s.quoteId], [{ postId: 'p1' }, 'r1']);
  pick(more(p, c2.querySelector('.post')), 'Reply with quote');
  assert.ok(c2.querySelector(':scope > .reply > .quote'), 'a post is quoted in its own reply box');
  assert.strictEqual(p.d.querySelector('.composer .quote'), null, 'never the new-post box');
});

test('a quote someone sent shows as a card above the text; the older blockquote stays in the text', () => {
  const p = page(); p.send(INIT);
  p.send({ type: 'messages', reset: true, messages: [
    m('1', { html: '<attachment id="9"></attachment><p>my answer</p>', quote: { id: '9', from: 'Jordan Lee', time: '2026-11-17T22:19:03Z', text: 'are you all ok?' } }),
    m('2', { html: '<blockquote itemtype="http://schema.skype.com/Reply"><p>old</p></blockquote>new' })] });
  const [a, b] = p.d.querySelectorAll('.msg');
  const card = a.querySelector(':scope > .quote');
  assert.strictEqual(card.nextElementSibling, a.querySelector(':scope > .body'), 'above the text');
  assert.deepStrictEqual([card.querySelector('.sender').textContent, card.querySelector('.quote-text').textContent, a.querySelector('.body').textContent], ['Jordan Lee', 'are you all ok?', 'my answer']);
  assert.strictEqual(card.querySelector('button.drop'), null);
  assert.ok(b.querySelector('.body blockquote'));
});
```

- [ ] **Step 2: Run them.** `cd parts/teams && node --test test/conversationPage.test.js`. Expected: the new tests FAIL, with no `Reply with quote` item.
- [ ] **Step 3: Implement** the behavior above.
- [ ] **Step 4: Run them again,** then `make -C parts/teams test`. Expected: PASS, Task 9's tests too.
- [ ] **Step 5: Commit.**

```bash
git add parts/teams/media/conversation.js parts/teams/media/conversation.css parts/teams/test/conversationPage.test.js
git commit -m "Teams: reply with quote on the page; quotes show as cards"
```

### Task 11: Closing

**Files:**
- Modify: `parts/teams/docs/notes/101-design.md`, `parts/teams/README.md`
- Delete: `docs/superpowers/plans/2026-12-01-teams-more-options.md`

- [ ] **Step 1: Run everything.** `make test` at the repo root. Expected: exit 0, with the no-company-names and old-name checks passing over the new files.
- [ ] **Step 2: Bring note 101 up to what was built.**
  - The section's Status says it was built, and when.
  - Every ruling made during the build is in the section.
  - "Where the pieces go" names the files as built, including `src/quotes.js` and `src/deletions.js`.
  - The two v1 rulings, "Files skip some messages" and "Deleted messages", are rewritten to say what happens now.
  - Record: "Built; its plan is deleted, and was last in <sha>". Take the SHA from `git rev-parse HEAD` before Step 4, so that `git show <sha>:docs/superpowers/plans/2026-12-01-teams-more-options.md` shows the plan.
  - Record: "There is no PR: the works session merges works3."
- [ ] **Step 3: Update the README.**
  - Add a feature line: "**More options:** ⋯ on a message offers Reply with quote, Copy link and, on your own messages, Delete, at once with Undo."
  - Add that deleting in a channel needs a login allowed to (the design's "Permissions").
  - The README already links to note 101, and note 101 to the README. Check both links are still there.
- [ ] **Step 4: Delete the plan and commit.**

```bash
git rm docs/superpowers/plans/2026-12-01-teams-more-options.md
git add parts/teams/docs/notes/101-design.md parts/teams/README.md
git commit -m "Teams more options: note 101 records what was built; the plan is deleted"
```

- [ ] **Step 5: Hand over to Sean.** The branch is ready for the works session to merge. It changes code, so a republish follows the merge.
