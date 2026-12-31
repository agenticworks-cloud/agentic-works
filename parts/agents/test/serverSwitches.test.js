'use strict';
// The switches of the repos' MCP servers (note 253, "A repo's MCP servers", src/serverSwitches.js): what the store has
// of them, the start that comes before a server is on and each way that it ends, what a chat is given, and what the
// lists show. Real files in a temp folder; the starts are the test's own, but for the last ones.
// a run that stops before it prints 'SERVERSWITCHES OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-switches-home-'));
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { keptFile, readKept, readServers, writeKept } = require('../src/repoServers');
const { createServerSwitches } = require('../src/serverSwitches');
const { startServer } = require('../src/startServer');

const HOME = process.env.HOME, dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aw-switches-')));
const VALUE = ['made', 'up', 'value', '12345'].join('-');      // of a variable, and one in a definition
const PROGRAM = path.join(__dirname, '..', 'bin', 'aw-repo-server.js');
const still = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => { setImmediate(r); }); };
/** Waits for what takes a while, 20 seconds at most. */
const until = async (there, what) => {
  for (let i = 0; i < 4000; i++) { const v = await there(); if (v) return v; await new Promise((r) => { setTimeout(r, 5); }); }
  throw new Error(`timed out waiting for ${what}`);
};
const npx = (...args) => ({ command: 'npx', args });
const TOOLS = (n) => [...Array(n).keys()].map((i) => ({ name: `tool-${i}`, inputSchema: { type: 'object' } }));

let made = 0;
/**
 * A window with some repos, `{ [name]: servers }`, each with a file of its own. `kept` is what the store has, `starts`
 * each start with the way to end it, and `known` the servers as last read.
 */
async function windowOf(repos, { kept = {}, home = path.join(HOME, `h${++made}`), ...more } = {}) {
  const top = path.join(dir, `w${++made}`), it = { kept, home, known: new Map(), starts: [], lines: [], changes: 0, again: [] };
  it.at = (name) => path.join(top, name);
  it.write = (name, mcpServers, file = '.mcp.json') => { const at = path.join(it.at(name), file); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, JSON.stringify({ mcpServers })); };
  it.read = async (name) => { it.known.set(it.at(name), await readServers({ path: it.at(name) }, { env: it.env })); };
  it.env = { KEY: VALUE };
  for (const [name, servers] of Object.entries(repos)) { it.write(name, servers); await it.read(name); }
  it.repos = () => [...it.known].map(([real, servers]) => ({ real, servers }));
  it.names = () => new Map([...it.known.keys()].map((real) => [real, path.basename(real)]));
  it.switches = createServerSwitches({
    home, env: it.env, chosen: () => it.kept, keep: async (real, its) => { it.kept = JSON.parse(JSON.stringify({ ...it.kept, [real]: { ...it.kept[real], ...its } })); },
    repoOf: (real) => (it.known.has(real) ? { real, name: path.basename(real), servers: it.known.get(real) } : undefined),
    readAgain: async (real) => { it.again.push(path.basename(real)); await it.read(path.basename(real)); },
    startServer: (def, o) => new Promise((resolve) => {
      const start = { def, o, isClosed: false, answer: (tools, words = {}) => resolve({ info: { name: 'acme' }, instructions: 'Use it.', tools: TOOLS(tools), close: async () => { start.isClosed = true; }, ...words }), refuse: (why) => resolve({ why }) };
      it.starts.push(start);
    }),
    log: (line) => { it.lines.push(line); }, onChange: () => { it.changes++; }, ...more,
  });
  it.flip = (repo, name, on = true) => it.switches.switchServer(it.at(repo), name, on);
  /** Switches one on, with a server that has `tools`. */
  it.on = async (repo, name, tools = 1) => { const n = it.starts.length, done = it.flip(repo, name); await until(() => it.starts[n], 'a start'); it.starts[n].answer(tools); await done; };
  it.row = (repo, name) => it.switches.rowsOf(it.at(repo), it.known.get(it.at(repo))).find((row) => row.name === name);
  it.given = (isFor = () => true) => it.switches.given(it.repos(), it.names(), isFor);
  it.file = (repo, name) => keptFile(home, it.at(repo), name);
  it.sum = (repo, name) => it.known.get(it.at(repo)).find((server) => server.name === name).sum;
  return it;
}
/** What a row says of its switch. */
const said = ({ isOn, isChanged, isStarting, failed, tools, wasShows }) => ({ ...(isOn && { isOn }), ...(isChanged && { isChanged }), ...(isStarting && { isStarting }), ...(failed && { failed }), ...(tools !== null && { tools }), ...(wasShows && { wasShows }) });

(async () => {
  // ---- on, and what comes of it
  {
    const JIRA = { command: 'npx', args: ['acme-jira', '${KEY}'], env: { TOKEN: VALUE } }, it = await windowOf({ widgets: { jira: JIRA, other: npx('other') } }), at = it.at('widgets');
    it.kept = { [at]: { words: false }, '/git/else': { cursor: true } };
    assert.deepStrictEqual([it.switches.hasServers(), it.switches.hasOn(at), it.given(), said(it.row('widgets', 'jira'))], [false, false, {}, {}]);
    const done = it.flip('widgets', 'jira'); await still();
    // it is started as the file says, with its variables, in the repo; and nothing is on yet
    const [{ def, o }] = it.starts;
    assert.deepStrictEqual([def, Object.keys(o).sort(), o.repo, o.env === it.env, o.ms, o.secrets, o.signal.aborted], [{ command: 'npx', args: ['acme-jira', VALUE], env: { TOKEN: VALUE } },
      ['env', 'ms', 'repo', 'secrets', 'signal'], at, true, 30000, [VALUE], false]);
    assert.deepStrictEqual([said(it.row('widgets', 'jira')), said(it.row('widgets', 'other')), it.changes, it.switches.hasServers(), it.given()], [{ isStarting: true }, {}, 1, false, {}]);
    // a second click while it is being started does nothing
    await it.flip('widgets', 'jira'); assert.deepStrictEqual([it.starts.length, it.changes], [1, 1]);
    it.starts[0].answer(5); await done;
    const sum = it.sum('widgets', 'jira'), kept = await readKept(it.file('widgets', 'jira'));
    assert.deepStrictEqual([it.starts[0].isClosed, it.again, kept], [true, ['widgets'], { sum, shows: 'npx acme-jira ${KEY}', info: { name: 'acme' }, instructions: 'Use it.', tools: TOOLS(5) }]);
    assert.deepStrictEqual(it.kept, { [at]: { words: false, servers: { jira: sum } }, '/git/else': { cursor: true } }, 'what else is kept stays');
    assert.deepStrictEqual([said(it.row('widgets', 'jira')), it.changes, it.switches.hasServers(), it.switches.hasOn(at), it.switches.hasOn('/git/else'), it.lines], [{ isOn: true, tools: 5 }, 2, true, true, false, ['The MCP server jira of widgets: 5 tools']]);
    // what a chat is given in its place: our program, with five arguments in this order
    const given = it.given(); assert.deepStrictEqual(given, { 'widgets-jira': { type: 'stdio', command: process.execPath,
      args: [PROGRAM, '--repo', at, '--name', 'jira', '--as', 'widgets-jira', '--sum', sum, '--kept', it.file('widgets', 'jira')], env: { ELECTRON_RUN_AS_NODE: '1' } } });
    assert(fs.existsSync(given['widgets-jira'].args[0]));
    assert.deepStrictEqual([it.given((real, server) => real !== at || server.name !== 'jira'), it.given((real, server) => real === at && server.name === 'jira')], [{}, given]);
    // nothing of its definition is in what the lists get, but for what it runs
    const row = it.row('widgets', 'jira');
    assert.deepStrictEqual(Object.keys(row), ['real', 'name', 'from', 'shows', 'needs', 'missing', 'why', 'file', 'line', 'isOn', 'isChanged', 'wasShows', 'isStarting', 'failed', 'tools']);
    assert.deepStrictEqual([row.real, row.name, row.from, row.shows, row.needs, row.missing, row.why, row.file, row.line], [at, 'jira', 'claude', 'npx acme-jira ${KEY}', ['KEY'], [], '', path.join(at, '.mcp.json'), 1]);
    assert(![JSON.stringify([row, given]), ...it.lines].some((text) => text.includes(VALUE)));

    // off: at once, with what was kept of it; and what else is on stays
    await it.on('widgets', 'other'); it.lines.length = 0; it.changes = 0;
    const off = it.flip('widgets', 'jira', false); await off;
    assert.deepStrictEqual([it.kept[at], fs.existsSync(it.file('widgets', 'jira')), fs.existsSync(it.file('widgets', 'other')), Object.keys(it.given()), said(it.row('widgets', 'jira')), it.changes, it.lines],
      [{ words: false, servers: { other: it.sum('widgets', 'other') } }, false, true, ['widgets-other'], {}, 1, []]);
    // off again: nothing; also for one that nobody knows
    await it.flip('widgets', 'jira', false); await it.flip('else', 'jira', false); assert.strictEqual(it.changes, 1);
    await it.flip('widgets', 'other', false); assert.deepStrictEqual([it.switches.hasServers(), it.switches.hasOn(at), it.given()], [false, false, {}]);
  }

  // ---- none is switched on that isn't known, or can't be
  {
    const it = await windowOf({ widgets: { both: { type: 'sse', url: 'https://mcp.acme.example' }, needs: npx('${NONE}'), a: npx('a') } }), at = it.at('widgets');
    for (const [repo, name] of [['widgets', 'both'], ['widgets', 'needs'], ['widgets', 'none'], ['else', 'a']]) await it.flip(repo, name);
    assert.deepStrictEqual([it.starts, it.changes, it.kept, it.lines], [[], 0, {}, []]);
    assert.deepStrictEqual([it.row('widgets', 'needs').why, said(it.row('widgets', 'needs'))], ["NONE isn't set.", {}]);
    // one that was on, and can't be started now, as its variable isn't set any more: no chat gets it, and it stays kept
    it.kept = { [at]: { servers: { needs: it.sum('widgets', 'needs') } } };
    assert.deepStrictEqual([it.given(), said(it.row('widgets', 'needs')), it.switches.hasServers()], [{}, {}, true]);
    // what is kept there and isn't a server's sum counts as nothing
    for (const servers of [null, 'x', [it.sum('widgets', 'a')], { a: true }, { a: '' }, { a: { sum: it.sum('widgets', 'a') } }]) {
      it.kept = { [at]: { servers } }; assert.deepStrictEqual([it.given(), said(it.row('widgets', 'a'))], [{}, {}], JSON.stringify(servers));
    }
    it.kept = { [at]: { servers: { a: 1 } }, '/git/else': {} }; assert.strictEqual(it.switches.hasServers(), false);
    it.kept = { '/git/else': { words: true }, [at]: { servers: { a: 'x' } } }; assert.strictEqual(it.switches.hasServers(), true); it.kept = {};
    // nor does one count of a repo that is gone
    const left = await windowOf({}, { kept: { '/git/gone': { servers: { a: 'x' } } }, isGone: (real) => real === '/git/gone' }); assert.strictEqual(left.switches.hasServers(), false);
    left.kept['/git/there'] = { servers: { a: 'x' } }; assert.strictEqual(left.switches.hasServers(), true);
    await it.on('widgets', 'a'); assert.deepStrictEqual(it.kept[at], { servers: { a: it.sum('widgets', 'a') } });
  }

  // ---- each way that a start can end, without anything in the store
  {
    const it = await windowOf({ widgets: { a: npx('a'), b: npx('b') } }), at = it.at('widgets');
    const fails = async (end, why, line = why) => {
      it.lines.length = 0; it.changes = 0; const done = it.flip('widgets', 'a'); await until(() => it.starts.length, 'a start'); await end(it.starts.pop()); await done;
      assert.deepStrictEqual([it.kept, said(it.row('widgets', 'a')), said(it.row('widgets', 'b')), it.lines, it.changes, fs.existsSync(it.file('widgets', 'a')), it.given()],
        [{}, { failed: why }, {}, [`The MCP server a of widgets: ${line}`], 2, false, {}]);
    };
    await fails((start) => start.refuse("It didn't answer within 30 seconds."), "It didn't answer within 30 seconds.");
    // the next click takes the last reason away; so does one that switches it off
    const next = it.flip('widgets', 'a'); assert.deepStrictEqual(said(it.row('widgets', 'a')), { isStarting: true }); await until(() => it.starts.length, 'a start'); it.starts.pop().refuse('It ended at once.'); await next;
    it.changes = 0; await it.flip('widgets', 'a', false); assert.deepStrictEqual([said(it.row('widgets', 'a')), it.changes], [{}, 1]);
    // our own folder can't be written to: words of ours, and the code alone
    fs.mkdirSync(it.home, { recursive: true }); fs.writeFileSync(path.join(it.home, '.cache'), '');
    await fails((start) => start.answer(1), "What it answered can't be kept (ENOTDIR)."); fs.rmSync(path.join(it.home, '.cache'));
    // what is thrown isn't told: a piece of a definition may be in it
    for (const [stand, why] of [[{ startServer: async () => { throw new Error(VALUE); } }, "It can't be started."], [{ keep: async () => { throw Object.assign(new Error(VALUE), { code: 'EIO' }); } }, "The switch can't be kept (EIO)."],
      [{ readAgain: async () => { throw new TypeError(VALUE); } }, "It can't be started."]]) {
      const its = await windowOf({ widgets: { a: npx('a') } }, stand), done = its.flip('widgets', 'a'); await still(); its.starts[0]?.answer(1); await done;
      assert.deepStrictEqual([said(its.row('widgets', 'a')), its.lines, its.kept], [{ failed: why }, [`The MCP server a of widgets: ${why}`], {}]);
    }
    const sick = await windowOf({ widgets: { a: npx('a') } }, { chosen: () => { throw new Error(VALUE); } }); await sick.flip('widgets', 'a', false); assert.deepStrictEqual(sick.lines, ["An MCP server's switch."]);
    // what couldn't be taken from the store is said, and it is still on
    let isShut = false; const shut = await windowOf({ widgets: { a: npx('a') } }, { keep: async (real, its) => { if (isShut) throw Object.assign(new Error(VALUE), { code: 'EIO' }); shut.kept = { [real]: its }; } });
    await shut.on('widgets', 'a'); isShut = true; shut.lines.length = 0; await shut.flip('widgets', 'a', false);
    assert.deepStrictEqual([shut.lines, said(shut.row('widgets', 'a')), fs.existsSync(shut.file('widgets', 'a'))], [["The MCP server a: the switch can't be kept (EIO)."], { isOn: true, tools: 1 }, true]);
    assert.strictEqual(it.kept[at], undefined);
  }

  // ---- off while it is being started: the start is stopped, and nothing of its answer is kept, whenever it comes
  {
    const it = await windowOf({ widgets: { a: npx('a') } }), at = it.at('widgets');
    const done = it.flip('widgets', 'a'); await still(); const [first] = it.starts;
    await it.flip('widgets', 'a', false); assert.deepStrictEqual([first.o.signal.aborted, said(it.row('widgets', 'a')), it.changes], [true, {}, 2]);
    // on again before the first has ended: that is a start of its own, and what the first says doesn't count
    const second = it.flip('widgets', 'a'); await until(() => it.starts[1], 'a start'); first.answer(9); await done;
    assert.deepStrictEqual([first.isClosed, said(it.row('widgets', 'a')), it.kept, fs.existsSync(it.file('widgets', 'a')), it.lines], [true, { isStarting: true }, {}, false, []]);
    it.starts[1].answer(2); await second; assert.deepStrictEqual([said(it.row('widgets', 'a')), it.lines, it.starts[1].o.signal.aborted], [{ isOn: true, tools: 2 }, ['The MCP server a of widgets: 2 tools'], false]);
    assert(it.kept[at].servers.a);
    // it comes as its files are read once more, as its answer is written, and as that is there
    for (const call of ['readAgain', 'writeFile', 'rename', 'stat']) {
      let go, isHeld = false, writes = 0; const held = new Promise((r) => { go = r; }), hold = async () => { isHeld = true; await held; };
      const io = { ...fs.promises, ...(call === 'readAgain' && { writeFile: async () => { writes++; } }), ...(call !== 'readAgain' && { [call]: async (...a) => { const its = await fs.promises[call](...a); if (!isHeld) await hold(); return its; } }) };
      const its = await windowOf({ widgets: { a: npx('a') } }, { io, ...(call === 'readAgain' && { readAgain: hold }) }), on = its.flip('widgets', 'a'); await still(); its.starts[0].answer(1);
      await until(() => isHeld, call); const off = its.flip('widgets', 'a', false); go(); await Promise.all([on, off]);
      assert.deepStrictEqual([its.kept[its.at('widgets')]?.servers ?? {}, fs.existsSync(its.file('widgets', 'a')), said(its.row('widgets', 'a')), its.given()], [{}, false, {}, {}], call);
      assert(!its.lines.some((line) => !line.endsWith(': 1 tool')) && !writes, call);
    }
    // off and on again while the first one's answer is being written: what the first does with the file is done before
    // the second writes its own
    let go, isHeld = false; const held = new Promise((r) => { go = r; }), io = { ...fs.promises, rename: async (...a) => { if (!isHeld) { isHeld = true; await held; } return fs.promises.rename(...a); } };
    const its = await windowOf({ widgets: { a: npx('a') } }, { io }), all = [its.flip('widgets', 'a')]; await still(); its.starts[0].answer(9); await until(() => isHeld, 'its answer');
    all.push(its.flip('widgets', 'a', false), its.flip('widgets', 'a')); await until(() => its.starts[1], 'a start'); its.starts[1].answer(2); await until(() => its.starts[1].isClosed, 'its end');
    // the second can't end before the first: it gets half a second in which to try
    let timer; await Promise.race([all[2], new Promise((r) => { timer = setTimeout(r, 500); })]); clearTimeout(timer); go(); await Promise.all(all);
    assert.deepStrictEqual([said(its.row('widgets', 'a')), (await readKept(its.file('widgets', 'a')))?.tools.length, its.lines], [{ isOn: true, tools: 2 }, 2, ['The MCP server a of widgets: 2 tools']]);
  }

  // ---- the window ends: what is being started is stopped, and nothing is kept, said or told
  {
    const it = await windowOf({ widgets: { a: npx('a'), b: npx('b') } }), all = [it.flip('widgets', 'a'), it.flip('widgets', 'b')]; await still(); it.changes = 0;
    it.switches.dispose(); assert.deepStrictEqual(it.starts.map((start) => start.o.signal.aborted), [true, true]);
    it.starts[0].answer(1); it.starts[1].refuse('It was stopped.'); await Promise.all(all);
    assert.deepStrictEqual([it.starts[0].isClosed, it.kept, it.changes, it.lines, it.again, fs.existsSync(it.file('widgets', 'a'))], [true, {}, 0, [], [], false]);
    await it.flip('widgets', 'a'); assert.strictEqual(it.starts.length, 2, 'and none is started after that');

    // as its answer is being written: it is deleted again, as nothing would do that later
    let go, isHeld = false; const held = new Promise((r) => { go = r; }), io = { ...fs.promises, rename: async (...a) => { await fs.promises.rename(...a); isHeld = true; await held; } };
    const late = await windowOf({ widgets: { a: npx('a') } }, { io }), on = late.flip('widgets', 'a'); await still(); late.starts[0].answer(1); await until(() => isHeld, 'its answer');
    late.switches.dispose(); go(); await on; assert.deepStrictEqual([late.kept, fs.existsSync(late.file('widgets', 'a'))], [{}, false]);

    // and as one is being switched off: that is done, and not told
    const off = await windowOf({ widgets: { a: npx('a') } }); await off.on('widgets', 'a'); off.changes = 0;
    const done = off.flip('widgets', 'a', false); off.switches.dispose(); await done;
    assert.deepStrictEqual([off.kept[off.at('widgets')].servers, off.changes], [{}, 0]);
  }

  // ---- two repos with a server of one name: what one does says nothing of the other
  {
    const it = await windowOf({ widgets: { a: npx('a') }, server: { a: npx('a') } }), done = it.flip('widgets', 'a'); await still();
    assert.deepStrictEqual([said(it.row('widgets', 'a')), said(it.row('server', 'a'))], [{ isStarting: true }, {}]);
    it.starts[0].refuse('It ended.'); await done; assert.deepStrictEqual([said(it.row('widgets', 'a')), said(it.row('server', 'a'))], [{ failed: 'It ended.' }, {}]);
  }

  // ---- a definition that changes: off until it is the old one again, and never on for what nobody has seen
  {
    const it = await windowOf({ widgets: { a: npx('one') } }), was = await (async () => { await it.on('widgets', 'a', 3); return it.given(); })();
    it.write('widgets', { a: npx('another') }); await it.read('widgets');
    assert.deepStrictEqual([it.given(), said(it.row('widgets', 'a')), it.row('widgets', 'a').shows, it.switches.hasServers()], [{}, { isChanged: true, wasShows: 'npx one' }, 'npx another', true]);
    it.write('widgets', { a: npx('one') }); await it.read('widgets'); assert.deepStrictEqual([it.given(), said(it.row('widgets', 'a'))], [was, { isOn: true, tools: 3 }]);
    // switched on as it is now, that counts, and the old one is what has changed then
    it.write('widgets', { a: npx('another') }); await it.read('widgets'); await it.on('widgets', 'a', 4); assert.deepStrictEqual(said(it.row('widgets', 'a')), { isOn: true, tools: 4 });
    it.write('widgets', { a: npx('one') }); await it.read('widgets'); assert.deepStrictEqual(said(it.row('widgets', 'a')), { isChanged: true, wasShows: 'npx another' });
    await it.flip('widgets', 'a', false); assert.deepStrictEqual([said(it.row('widgets', 'a')), it.kept[it.at('widgets')].servers], [{}, {}], 'its switch takes it away as well');
    // why the last start failed is about that definition alone
    const no = it.flip('widgets', 'a'); await until(() => it.starts[2], 'a start'); it.starts[2].refuse('It ended.'); await no; it.write('widgets', { a: npx('another') }); await it.read('widgets');
    assert.deepStrictEqual(said(it.row('widgets', 'a')), {}); it.write('widgets', { a: npx('one') }); await it.read('widgets'); assert.deepStrictEqual(said(it.row('widgets', 'a')), { failed: 'It ended.' });

    // while it is being started: what has answered isn't what the file says now
    const CHANGED = 'What it runs changed while it was being started. Switch it on again to start that.', GONE = "It isn't there any more.";
    for (const [now, want, why] of [[{ a: npx('new') }, { failed: CHANGED }, CHANGED], [{}, undefined, GONE]]) {
      const its = await windowOf({ widgets: { a: npx('old') } }), done = its.flip('widgets', 'a'); await still(); its.write('widgets', now); its.starts[0].answer(1); await done;
      const row = its.row('widgets', 'a'); assert.deepStrictEqual([its.kept, its.given(), row && said(row), fs.existsSync(its.file('widgets', 'a')), its.lines], [{}, {}, want, false, [`The MCP server a of widgets: ${why}`]]);
      // and nothing is said of that where it is the old one again
      its.write('widgets', { a: npx('old') }); await its.read('widgets'); assert.deepStrictEqual(said(its.row('widgets', 'a')), {});
    }
  }

  // ---- two windows with one store and one disk: what one switches on, the other has too
  {
    const servers = { a: npx('a'), b: npx('b') }, one = await windowOf({ widgets: servers }), two = await windowOf({}, { home: one.home, chosen: () => one.kept });
    two.known = one.known;
    // (it wouldn't start in the second one before, which says nothing of it once the first has switched it on)
    const no = two.switches.switchServer(one.at('widgets'), 'a', true); await until(() => two.starts[0], 'a start'); two.starts[0].refuse('It ended.'); await no; assert.strictEqual(two.switches.rowsOf(one.at('widgets'), one.known.get(one.at('widgets')))[0].failed, 'It ended.');
    await one.on('widgets', 'b', 1); await one.on('widgets', 'a', 7); assert.deepStrictEqual(one.lines, ['The MCP server b of widgets: 1 tool', 'The MCP server a of widgets: 7 tools']);
    assert.deepStrictEqual([two.switches.hasServers(), two.given(), one.row('widgets', 'a').tools], [true, one.given(), 7]);
    const row = () => two.switches.rowsOf(one.at('widgets'), one.known.get(one.at('widgets')))[0];
    // how many tools it has comes with its next scan or look, and a file is read again only where it is another one
    assert.deepStrictEqual([said(row()), await two.switches.readAnswers(one.at('widgets')), said(row()), await two.switches.readAnswers(one.at('widgets'))], [{ isOn: true }, true, { isOn: true, tools: 7 }, false]);
    assert.strictEqual(two.switches.rowsOf(one.at('widgets'), one.known.get(one.at('widgets')))[1].tools, 1); await one.flip('widgets', 'b', false);
    fs.utimesSync(one.file('widgets', 'a'), new Date(2026, 0, 1), new Date(2026, 0, 1)); let reads = 0; const io = { ...fs.promises, readFile: async (...a) => { reads++; return fs.promises.readFile(...a); } }, three = await windowOf({}, { home: one.home, chosen: () => one.kept, io }), its = one.at('widgets'), file = one.file('widgets', 'a');
    for (let i = 0; i < 3; i++) await three.switches.readAnswers(its); assert.strictEqual(reads, 1);
    const kept = await readKept(file), when = fs.statSync(file).mtime; await writeKept(file, { ...kept, tools: TOOLS(8) }); fs.utimesSync(file, when, when); assert.deepStrictEqual([await three.switches.readAnswers(its), reads], [true, 2], 'another size');
    fs.utimesSync(file, when, new Date(+when + 1000)); assert.deepStrictEqual([await three.switches.readAnswers(its), reads], [true, 3], 'another time');
    // an answer that is about another definition says nothing of this one, and one that is gone or broken no number
    await writeKept(file, { ...kept, sum: 'x', shows: 'other' }); await two.switches.readAnswers(its); assert.deepStrictEqual(said(row()), { isOn: true });
    fs.writeFileSync(file, '{'); await two.switches.readAnswers(its); assert.deepStrictEqual([said(row()), row().tools], [{ isOn: true }, null]);
    await writeKept(file, kept); await two.switches.readAnswers(its); assert.strictEqual(row().tools, 7); fs.rmSync(file); assert.deepStrictEqual([await two.switches.readAnswers(its), row().tools, await two.switches.readAnswers(its)], [true, null, false]);
    // with the definition that it is about gone, only an answer to that one says what it was
    await writeKept(file, kept); await two.switches.readAnswers(its); const other = [{ ...one.known.get(its)[0], sum: 'new' }], old = () => two.switches.rowsOf(its, other)[0].wasShows; assert.strictEqual(old(), 'npx a');
    await writeKept(file, { ...kept, sum: 'x', shows: 'other' }); await two.switches.readAnswers(its); assert.strictEqual(old(), '');
    // none is read of what isn't on
    reads = 0; one.kept = {}; await writeKept(file, kept); assert.deepStrictEqual([await three.switches.readAnswers(its), reads], [false, 0]);
  }

  // ---- what a chat is given has the names in one order, and no switch renames another. An address has two more
  // variables
  {
    const it = await windowOf({ widgets: { b: npx('b'), 'b?': npx('d'), 'b!': npx('c'), a: { url: 'https://mcp.acme.example/x', headers: { Authorization: VALUE } } }, server: { z: npx('z'), web: { type: 'http', url: '${URL_OF:-https://mcp.acme.example}' }, run: { type: 'stdio', command: 'npx', url: 'https://mcp.acme.example' } } });
    await it.on('widgets', 'b!'); assert.deepStrictEqual(Object.keys(it.given()), ['widgets-b--2']);
    for (const name of ['b', 'a']) await it.on('widgets', name); for (const name of ['z', 'web', 'run']) await it.on('server', name);
    const all = it.given(), REMOTE = { ELECTRON_RUN_AS_NODE: '1', NODE_USE_ENV_PROXY: '1', NODE_USE_SYSTEM_CA: '1' };
    assert.deepStrictEqual(Object.keys(all), ['server-run', 'server-web', 'server-z', 'widgets-a', 'widgets-b', 'widgets-b--2']);
    assert.deepStrictEqual(Object.entries(all).filter(([, its]) => its.env.NODE_USE_ENV_PROXY).map(([name, its]) => [name, its.env]), [['server-web', REMOTE], ['widgets-a', REMOTE]]);
    assert(!JSON.stringify(all).includes(VALUE));
    it.known = new Map([...it.known].reverse()); assert.strictEqual(JSON.stringify(it.given()), JSON.stringify(all), 'also where the repos come in another order');
    await it.flip('widgets', 'b', false); assert.deepStrictEqual(Object.keys(it.given()), Object.keys(all).filter((name) => name !== 'widgets-b'));
  }

  // ---- names that an object has by itself, and one with a sign that doesn't show
  {
    const it = await windowOf({ widgets: {} }), at = it.at('widgets'), NAMES = ['__proto__', 'constructor', 'toString', 'two words'];
    fs.writeFileSync(path.join(at, '.mcp.json'), `{"mcpServers":{${NAMES.map((name) => `"${name}":{"command":"npx"}`)}}}`); await it.read('widgets');
    assert.deepStrictEqual(NAMES.map((name) => said(it.row('widgets', name))), NAMES.map(() => ({})));
    for (const [i, name] of NAMES.entries()) { await it.on('widgets', name, i + 1); assert.deepStrictEqual(said(it.row('widgets', name)), { isOn: true, tools: i + 1 }, name); }
    assert.deepStrictEqual([Object.keys(it.given()).length, Object.keys(it.kept[at].servers)], [4, NAMES]);
    for (const name of NAMES) await it.flip('widgets', name, false); assert.deepStrictEqual([it.given(), Object.keys(it.kept[at].servers)], [{}, []]);
  }

  // ---- with a real start and a real server: what a chat is given works, as Claude Code would start it
  {
    const file = path.join(dir, 'server.js'), notes = path.join(dir, 'notes');
    fs.writeFileSync(file, `(${function serve() {
      const { appendFileSync } = require('fs'), write = (o) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
      appendFileSync(process.argv[2], `${process.pid} ${process.env.TOKEN}\n`);
      require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
        const { id, method, params } = JSON.parse(line);
        if (method === 'initialize') write({ id, result: { serverInfo: { name: 'acme' }, instructions: 'Use it.' } });
        else if (method === 'tools/list') write({ id, result: { tools: ['find', 'open'].map((name) => ({ name, inputSchema: { type: 'object' } })) } });
        else if (method === 'tools/call') write({ id, result: { content: [{ type: 'text', text: `${params.name} it` }] } });
      });
    }})();\n`);
    const it = await windowOf({ widgets: { find: { command: process.execPath, args: [file, notes], env: { TOKEN: '${KEY}' } }, broken: { command: process.execPath, args: ['-e', 'process.exit(3)'] } } }, { startServer });
    Object.assign(it.env, { PATH: process.env.PATH, HOME }); it.changes = 0;
    await it.flip('widgets', 'find'); assert.deepStrictEqual([said(it.row('widgets', 'find')), it.lines, it.changes], [{ isOn: true, tools: 2 }, ['The MCP server find of widgets: 2 tools'], 2]);
    const [pid, token] = fs.readFileSync(notes, 'utf8').trim().split(' '); assert.strictEqual(token, VALUE);
    await until(() => { try { process.kill(Number(pid), 0); return false; } catch { return true; } }, 'its end');
    await it.flip('widgets', 'broken'); assert.match(said(it.row('widgets', 'broken')).failed, /\bended\b/);
    const { command, args, env } = it.given()['widgets-find'], p = spawn(command, args, { env: { ...it.env, ...env }, cwd: dir, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); const answers = () => out.split('\n').slice(0, -1).map((line) => JSON.parse(line));
    const ask = async (id, method, params) => { p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); return (await until(() => answers().find((m) => m.id === id), method)).result; };
    assert.strictEqual((await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })).instructions, 'Use it.');
    assert.deepStrictEqual([(await ask(2, 'tools/list')).tools.map(({ name }) => name), (await ask(3, 'tools/call', { name: 'open', arguments: {} })).content], [['find', 'open'], [{ type: 'text', text: 'open it' }]]);
    const gone = new Promise((r) => { p.on('close', r); }); p.stdin.end(); assert.strictEqual(await gone, 0);
  }

  console.log('SERVERSWITCHES OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { console.error('SERVERSWITCHES FAILED:', e.stack || e.message); process.exit(1); });
