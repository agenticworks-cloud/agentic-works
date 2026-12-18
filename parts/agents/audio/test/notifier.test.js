'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { createNotifier } = require('../src/notifier');

const BUTTONS = [{ id: 'join', label: 'Join' }, { id: 'snooze', label: 'Snooze 5m' }, { id: 'dismiss', label: 'Dismiss' }];

function fakeSpawn(run) {
  const calls = [];
  const spawn = (cmd, args) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    calls.push({ cmd, args });
    setImmediate(() => run(child));
    return child;
  };
  return { spawn, calls };
}

test('linux spawns notify-send with three actions and resolves the printed id', async () => {
  const f = fakeSpawn((c) => { c.stdout.emit('data', 'snooze\n'); c.emit('close', 0); });
  const n = createNotifier({ platform: 'linux', spawn: f.spawn, has: () => true });
  assert.strictEqual(n.available, true);
  const id = await n.show({ title: 'Standup', body: 'Standup starts in 5 minutes', buttons: BUTTONS });
  assert.strictEqual(id, 'snooze');
  assert.deepStrictEqual(f.calls, [{ cmd: 'notify-send', args: ['--app-name', 'Agentic Works', '--wait', '-A', 'join=Join', '-A', 'snooze=Snooze 5m', '-A', 'dismiss=Dismiss', '--', 'Standup', 'Standup starts in 5 minutes'] }]);
});

test('linux without notify-send is not available', () => {
  assert.strictEqual(createNotifier({ platform: 'linux', has: () => false }).available, false);
});

test('linux resolves null when the notification is closed', async () => {
  const f = fakeSpawn((c) => c.emit('close', 0));
  const n = createNotifier({ platform: 'linux', spawn: f.spawn, has: () => true });
  assert.strictEqual(await n.show({ title: 'T', body: 'B', buttons: BUTTONS }), null);
});

test('mac runs osascript and resolves null', async () => {
  const f = fakeSpawn((c) => c.emit('close', 0));
  const n = createNotifier({ platform: 'darwin', spawn: f.spawn, has: () => true });
  assert.strictEqual(n.available, true);
  assert.strictEqual(await n.show({ title: 'Acme "sync"', body: 'Starts now', buttons: BUTTONS }), null);
  assert.strictEqual(f.calls[0].cmd, 'osascript');
  assert.deepStrictEqual(f.calls[0].args, ['-e', 'display notification "Starts now" with title "Acme \\"sync\\""']);
});

test('win32 is not available', async () => {
  const n = createNotifier({ platform: 'win32', has: () => true });
  assert.strictEqual(n.available, false);
  assert.strictEqual(await n.show({ title: 'T', body: 'B', buttons: [] }), null);
});

test('a child that errors resolves null', async () => {
  const f = fakeSpawn((c) => c.emit('error', new Error('spawn notify-send ENOENT')));
  const n = createNotifier({ platform: 'linux', spawn: f.spawn, has: () => true });
  assert.strictEqual(await n.show({ title: 'T', body: 'B', buttons: BUTTONS }), null);
});

test('a spawn that throws resolves null', async () => {
  const n = createNotifier({ platform: 'linux', spawn: () => { throw new Error('boom'); }, has: () => true });
  assert.strictEqual(await n.show({ title: 'T', body: 'B', buttons: BUTTONS }), null);
});

test('a title or body that begins with a dash is not read as an option', async () => {
  const f = fakeSpawn((c) => c.emit('close', 0));
  const n = createNotifier({ platform: 'linux', spawn: f.spawn, has: () => true });
  await n.show({ title: '--urgency=critical', body: '- Weekly sync', buttons: BUTTONS });
  const a = f.calls[0].args;
  assert.deepStrictEqual(a.slice(-3), ['--', '--urgency=critical', '- Weekly sync']);
});

test('aborted (the dialog answered first): notify-send gets SIGINT, which takes its notification down, and resolves null', async () => {
  const killed = [];
  const f = fakeSpawn((c) => { c.kill = (sig) => { killed.push(sig); setImmediate(() => c.emit('close', null, sig)); }; });
  const n = createNotifier({ platform: 'linux', spawn: f.spawn, has: () => true });
  const ctl = new AbortController();
  const p = n.show({ title: 'T', body: 'B', buttons: BUTTONS, signal: ctl.signal });
  await new Promise((r) => setImmediate(r));
  ctl.abort();
  assert.strictEqual(await p, null);
  assert.deepStrictEqual(killed, ['SIGINT']);
  // aborted before it ran: nothing is spawned
  const before = new AbortController(); before.abort();
  assert.strictEqual(await n.show({ title: 'T', body: 'B', buttons: BUTTONS, signal: before.signal }), null);
  assert.strictEqual(f.calls.length, 1);
});
