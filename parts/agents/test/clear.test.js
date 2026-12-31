'use strict';
// Claude Code's /clear, as the host takes it (note 232): it starts another conversation in the same process, and the tab
// goes by that one from then on, so that whatever starts a process later resumes it and not the one that was cleared.
// The tab's items go with it, and a name the user gave it. No model calls: the agents are fakes.
// a run that stops before it prints 'CLEAR OK' fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required, and no folder of
// Claude Code's or usage readings of a developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-clear-'));
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.AGENTIC_WORKS_USAGE_DIR;
delete process.env.AWS_PROFILE; delete process.env.AWS_REGION;
const assert = require('assert');
const { install, fakeView, created, flush } = require('./stubs');
const ItemChats = require('../src/itemChats');

const last = () => created[created.length - 1];
/** A window with its view ready, on a reload of `from` when it is given */
const open = async (from) => {
  const m = install(from && from.memento._dump(), from ? { globals: from.globalState._dump() } : {}); await flush();
  const v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); await flush();
  return { m, v };
};
const send = async (v, sid, text) => { v.fire({ type: 'send', sid, text }); await flush(); };
const recordOf = (m, key) => m.globalState._dump()[ItemChats.RECORD_PREFIX + key].session;
const moves = (m) => m.ui.traces.filter((l) => /the chat goes on in session/.test(l)).map((l) => l.slice(l.indexOf('openItemChat')));

(async () => {
  // ---- the tab is on the conversation its process is on: saved so, and resumed by the next process, also after a reload
  {
    const { m, v } = await open();
    v.fire({ type: 'new', kind: 'claude' }); const c = v.lastTabs().active, s = m.perch.get(c);
    await send(v, c, 'hi');
    const a = last(), old = s.toState().resume;
    assert.ok(old, 'a tab with a conversation');
    a.cleared('after-clear'); await flush();
    const state = s.toState();
    assert.deepStrictEqual([state.resume, state.periods.map((p) => p.resume), 'copyOf' in state.periods[0]], ['after-clear', ['after-clear'], false], 'and what was cleared is no session it is a copy of');
    assert.ok(!JSON.stringify(state).includes(`"${old}"`), 'the old id is named nowhere');
    assert.strictEqual(m.memento._dump()['perch.sessions.v1'].sessions.find((x) => x.id === c).resume, 'after-clear', 'saved at once');
    assert.strictEqual(m.perch.owner('claude', 'after-clear'), s);
    s.restart();
    await send(v, c, 'go on');
    assert.deepStrictEqual([last() !== a, last().o.resume, last().o.fork], [true, 'after-clear', undefined], 'the next process');
    m.perch.dispose();
    const r = await open(m);
    await send(r.v, c, 'and now?');
    assert.strictEqual(last().o.resume, 'after-clear', 'after a reload of the window too');
    r.m.perch.dispose();
  }

  // ---- a name the user gave the tab goes to the new conversation's record, at the turn's end; a tab he didn't name
  // writes nothing
  {
    const { m, v } = await open();
    v.fire({ type: 'new', kind: 'claude' }); const named = v.lastTabs().active;
    v.fire({ type: 'new', kind: 'claude' }); const plain = v.lastTabs().active;
    v.fire({ type: 'new', kind: 'codex' }); const codex = v.lastTabs().active;
    const agents = new Map();
    for (const sid of [named, plain, codex]) { await send(v, sid, 'hi'); agents.set(sid, last()); }
    for (const sid of [named, codex]) { await m.perch.setTitle(m.perch.get(sid), 'Mine'); }
    for (const [sid, id] of [[named, 'named-clear'], [plain, 'plain-clear'], [codex, 'codex-next']]) {
      await send(v, sid, 'hold on');
      const a = agents.get(sid);
      m.store.renamed.length = 0;
      a.cleared(id); await flush();
      assert.deepStrictEqual(m.store.renamed, [], 'not during the turn');
      a.finish(); await flush();
      assert.deepStrictEqual(m.store.renamed.map((x) => x.slice(0, 3)), sid === named ? [['claude', id, 'Mine']] : [], sid === codex ? 'a Codex tab has no /clear' : id);
    }
    m.perch.dispose();
  }

  // ---- an item's chat (an Ask chat) is the new conversation from then on, at once
  {
    const { m, v } = await open();
    assert.deepStrictEqual(await m.commands['perch.openItemChat']({ key: 'jira:PROJ-1', name: 'PROJ-1', about: 'About PROJ-1.' }), { result: 'created' });
    const c = v.lastTabs().active;
    await send(v, c, 'hi');
    const a = last(), old = m.perch.get(c).toState().resume;
    assert.strictEqual(recordOf(m, 'jira:PROJ-1'), old);
    await send(v, c, 'hold on');
    a.cleared('after-clear'); await flush();
    assert.strictEqual(recordOf(m, 'jira:PROJ-1'), 'after-clear', 'the turn still running');
    assert.deepStrictEqual(moves(m), [`openItemChat jira:PROJ-1: the chat goes on in session after-cl, cleared from ${old.slice(0, 8)}`]);
    a.finish(); await flush();
    assert.strictEqual(moves(m).length, 1, 'moved once');
    m.perch.dispose();
  }

  // ---- the record's title of a conversation that holds /clear alone is not taken: the tab keeps the one it has until
  // the new conversation has its own
  {
    const { m, v } = await open();
    v.fire({ type: 'new', kind: 'claude' }); const c = v.lastTabs().active, s = m.perch.get(c);
    await send(v, c, 'the flush bug');
    const a = last(), record = { kind: 'claude', id: 'after-clear', title: '/clear', named: false };
    m.store.sessions.push(record);
    a.cleared('after-clear'); await send(v, c, 'next');
    assert.deepStrictEqual([v.tab(c).title, s.named], ['the flush bug', false]);
    record.title = 'something said'; await send(v, c, 'more');
    assert.strictEqual(v.tab(c).title, 'something said');
    // a user who names a session /clear has named it
    Object.assign(record, { title: '/clear', named: true }); await send(v, c, 'and more');
    assert.deepStrictEqual([v.tab(c).title, s.named], ['/clear', true]);
    m.perch.dispose();
  }

  // ---- a copy under way (copyRefused): the copy's own id is no /clear
  const REFUSED = { kind: 'error', text: 'This session belongs to another account, so nothing was sent. Send a message to choose which account to use.' };
  // an item's tab, its conversation refused, in the first turn of a copy of it: nothing has moved yet
  const inCopy = async () => {
    const { m, v } = await open();
    await m.commands['perch.openItemChat']({ key: 'jira:PROJ-2', name: 'PROJ-2', about: 'About PROJ-2.' });
    const c = v.lastTabs().active, s = m.perch.get(c);
    await send(v, c, 'hi');
    const first = last(), old = s.toState().resume;
    first.emit({ kind: 'result', ok: true, cost: 3 });   // the sentence naming the item went with that turn, so the next message is as typed
    await send(v, c, 'hold on');
    first.ended = true;
    first.emit(REFUSED);
    first.emit({ kind: 'busy', busy: false }); await flush();
    const copy = last(), copied = s.toState().resume;
    assert.deepStrictEqual([copy !== first, copy.o.fork, copied !== old], [true, true, true]);
    assert.deepStrictEqual([s.toState().periods[0].copyOf, recordOf(m, 'jira:PROJ-2'), moves(m)], [[old], old, []], 'the copy has not answered yet');
    return { m, s, copy, old, copied };
  };
  {
    const { m, copy, old, copied } = await inCopy();
    copy.finish(); await flush();
    assert.strictEqual(recordOf(m, 'jira:PROJ-2'), copied);
    assert.deepStrictEqual(moves(m), [`openItemChat jira:PROJ-2: the chat goes on in session ${copied.slice(0, 8)}, a copy of ${old.slice(0, 8)}`]);
    m.perch.dispose();
  }
  // one queued behind that turn is: the item's chat moves at once, from the conversation it is on still, and again with
  // the next one. The new conversation's cost starts at 0
  {
    const { m, s, copy, old } = await inCopy();
    copy.emit({ kind: 'result', ok: true, cost: 4 });
    copy.cleared('after-copy'); await flush();
    assert.deepStrictEqual([recordOf(m, 'jira:PROJ-2'), s.agentSessionId, s.costSoFar], ['after-copy', 'after-copy', 0], 'the turn still running');
    assert.deepStrictEqual(['copyOf' in s.toState().periods[0], m.perch.owner('claude', old)], [false, null], 'nor is what the copy was made of a session of the tab any more');
    copy.cleared('and-again'); await flush();
    assert.strictEqual(recordOf(m, 'jira:PROJ-2'), 'and-again');
    copy.finish(); await flush();
    assert.deepStrictEqual([recordOf(m, 'jira:PROJ-2'), moves(m).length, moves(m)[0]], ['and-again', 2, `openItemChat jira:PROJ-2: the chat goes on in session after-co, cleared from ${old.slice(0, 8)}`]);
    m.perch.dispose();
  }
  // nor behind a copy that was refused too: the tab goes back to its own conversation, which keeps its cost and its
  // item
  {
    const { m, s, copy, old } = await inCopy();
    copy.ended = true; copy.emit(REFUSED); copy.cleared('after-copy');
    copy.emit({ kind: 'busy', busy: false }); await flush();
    assert.deepStrictEqual([s.agentSessionId, s.costSoFar, recordOf(m, 'jira:PROJ-2'), moves(m)], [old, 3, old, []]);
    m.perch.dispose();
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('CLEAR OK');
})().catch((e) => { console.error(e); process.exit(1); });
