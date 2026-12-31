'use strict';
// What is picked for a chat, on the machine as well (note 225, chatPicks.js): what a window in a browser files of its
// chats, and what the one that is opened in its place has of that, with the chats as they were saved before. Both run
// in this process, on one storage, as two windows of one workspace do; windowGoes.test.js has them as processes, with
// the tab at his desk. No model calls: the agents are fakes.
// a run that stops before it prints 'CHAT PICKS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-chat-picks-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-cp-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
const { alone, row } = require('./aloneWindow');
const { flush, knobs } = require('./stubs');
const { PROFILES, newHome } = require('./groupWindow');
const { publishOpen } = require('../src/itemChats');
process.env.HOME = newHome({ b: 'personal', c: 'personal' }, []);   // where the accounts a, b and c are signed in, and the last two are one group

const same = assert.deepStrictEqual;
/** One check, by its name, which a failure is told with. */
async function check(name, run) {
  try { await run(); } catch (e) { throw Object.assign(e, { check: name }); }
}
const until = async (there) => { for (let i = 0; i < 2000 && !there(); i++) await new Promise((r) => { setTimeout(r, 5); }); };

const AT = 1.8e12, NEVER = { mode: 0, name: 0, ide: 0, on: 0, pack: 0 }, ALL = ['low', 'medium', 'high', 'xhigh', 'max'];
const model = (value, label, efforts, more) => ({ value, label, resolved: `claude-${value}-resolved`, description: label, efforts, defaultEffort: '', ...more });
// two models with fast mode, and one that takes fewer efforts
const CLAUDE = { defaultModel: { label: 'Opus 5.5', model: 'claude-opus-resolved', efforts: ALL, defaultEffort: '', fast: true }, models: [model('opus', 'Opus 5.5', ALL, { fast: true }), model('old', 'Opus 4.6', ['low', 'high'])], commands: [] };
/** A window in a browser, on the accounts a and b; `state` is what it had saved, with the clock at `at`. */
const browser = (x) => alone({ at: AT, uiKind: 2, profiles: PROFILES, catalogs: { claude: CLAUDE }, ...x });
/** A chat of his, on account a, in the conversation c1, or in none yet; or a Codex one. */
const chat = (a, { kind = 'claude', ...x } = {}) => a.perch.addSession(kind, { title: 'Release notes', named: true, resume: 'c1', profile: kind === 'claude' ? 'a' : 'p-chatgpt', ...x });
/** What that window had saved, up to now: what it saves from then on is in nothing that a later one gets. */
const goes = (a) => a.m.memento._dump();
const storage = (a) => path.join(a.m.context.globalStorageUri.fsPath, 'picks'), fileOf = (a, sid) => path.join(storage(a), `${sid}.json`);
const filed = (a, sid) => (fs.existsSync(fileOf(a, sid)) ? JSON.parse(fs.readFileSync(fileOf(a, sid), 'utf8')) : null);
const put = (a, sid, text) => { fs.mkdirSync(storage(a), { recursive: true }); fs.writeFileSync(fileOf(a, sid), typeof text === 'string' ? text : JSON.stringify(text)); };
const FIELDS = ['title', 'titled', 'unsaved', 'named', 'mode', 'ide', 'profile', 'wayWanted', 'alone', 'chosenOn', 'perBackend', 'model', 'effort', 'fast', 'pack', 'packTold', 'packWhenIdle', 'packMissing'];
const has = (s) => structuredClone(Object.fromEntries(FIELDS.map((k) => [k, s[k]])));
/** The file of a chat in the conversation c1 that has all of `its`, picked there at the times `at`. */
const asFiled = ({ mode, ...its }, { mode: when, ...at }) => ({ version: 1, kind: 'claude', resume: 'c1', modes: when ? { 'claude:c1': { mode, at: when } } : {}, pickedAt: at, ...its });
/** The five times that a chat's file has, that of its mode in the conversation c1. */
const times = (a, sid) => { const { modes, pickedAt } = filed(a, sid); return { ...pickedAt, mode: modes['claude:c1']?.at || 0 }; };
/** The chat's lines, without the one that each has here which is brought back: its agent's record isn't there. */
const lines = (s) => s.history.filter((h) => h.kind === 'note' && !h.text.startsWith('resumed ')).map((h) => h.text);
/** What the log says of a chat's file. */
const said = (a) => a.ui.traces.filter((l) => l.includes('picked for it')).map((l) => l.slice(l.indexOf('tab ')));

// ---- what is filed

async function whatIsFiled() {
  await check('each pick, with its time', async () => {
    const a = await browser(), s = chat(a); await flush(); a.perch.persist(); same([filed(a, s.id), s.pickedAt, goes(a)['perch.sessions.v1'].sessions[0].pickedAt], [null, NEVER, NEVER], 'nothing is picked yet');
    const its = { ...has(s) }, saved = () => goes(a)['perch.sessions.v1'].sessions[0].pickedAt; let at = NEVER, now = AT;
    const ON_B = { profile: 'b', chosenOn: 'b', perBackend: { a: { model: 'opus', effort: 'high' } }, model: '', effort: '', fast: false };
    for (const [part, pick, gives] of [
      ['ide', () => s.setIde(true), { ide: true }], ['mode', () => s.setMode('plan'), { mode: 'plan' }], ['on', () => s.setModel('opus'), { model: 'opus' }], ['on', () => s.setEffort('high'), { effort: 'high' }],
      ['on', () => s.setFast(true), { fast: true }], ['on', () => s.setProfile('b'), ON_B], ['on', () => s.setProfile('b', { alone: true }), { alone: true }], ['pack', () => s.setPack('pstack'), { pack: 'pstack' }],
      ['name', () => a.perch.setTitle(s, 'Notes of 1.2'), { title: 'Notes of 1.2' }], ['mode', () => s.setMode('default'), { mode: 'default' }],
    ]) {
      await a.later(1000); now += 1000; await pick(); await flush(); at = { ...at, [part]: now }; Object.assign(its, gives);
      same(filed(a, s.id), asFiled(its, at)); same([has(s), saved()], [its, at]);
      // the window saves its chats at many a thing that is no pick of his: the times stay, in the file and in its state
      await a.later(1000); now += 1000; const { mtimeMs } = fs.statSync(fileOf(a, s.id)); s.dir = `/work/${now}`; a.perch.persist(); same([filed(a, s.id), fs.statSync(fileOf(a, s.id)).mtimeMs, saved()], [asFiled(its, at), mtimeMs, at]);
    }
    for (const mode of ['plan', 'auto']) s.setMode(mode); same(filed(a, s.id).modes, { 'claude:c1': { mode: 'auto', at: now } }, 'the second of two at one time'); a.perch.dispose();
  });

  // one picked during a turn is the chat's from that pick on, though it takes it up as the turn is over
  await check('a pack picked during a turn', async () => {
    const a = await browser(), s = chat(a), its = () => { const { pack, packTold, packWhenIdle, packMissing, pickedAt } = filed(a, s.id); same([packWhenIdle, packMissing], [null, null]); return [pack, packTold, pickedAt.pack]; }; s.send('hold on'); await flush(); knobs.results = true;
    try {
      await a.later(1000); s.setPack('pstack'); same([s.pack, its()], ['trivialpowers', ['pstack', 'trivialpowers', AT + 1000]]); await a.later(1000); s.agent.finish(); await flush(); same([s.pack, s.packWhenIdle, its()], ['pstack', null, ['pstack', 'trivialpowers', AT + 1000]]);
      await a.later(1000); s.send('two'); await flush(); same(its(), ['pstack', 'pstack', AT + 1000], 'the agent has been told of it');
    } finally { delete knobs.results; }
    // whether the chat's account has it is looked at in each window, as an agent starts (packCheck)
    s.packMissing = 'pstack'; s.setIde(true); same([filed(a, s.id).ide, its()], [true, ['pstack', 'pstack', AT + 1000]]);
    a.perch.dispose();
  });

  // the agent titles a chat that he hasn't named. That is no pick, but a name that he gave it is, wherever he did
  await check('a title that he did not give', async () => {
    const a = await browser(), s = chat(a, { title: undefined, named: undefined }), its = () => { const { title, named, pickedAt } = filed(a, s.id); return [title, named, pickedAt.name]; };
    await a.later(1000); a.perch.adoptTitle(s, { title: 'Two parsers' }); same(its(), ['Two parsers', false, 0]); await a.later(1000); a.perch.adoptTitle(s, { title: 'Parsers', named: true }); same(its(), ['Parsers', true, AT + 2000]); a.perch.dispose();
  });

  // the profile of one is still to be made (LEGACY_WAYS): it has none that another window could take. That one makes
  // it, as it starts
  await check('a chat that waits for its profile', async () => {
    const a = await browser(), s = chat(a, { profile: '', wayWanted: 'bedrock' }), state = goes(a), later = async () => { const b = await browser({ state }), t = b.perch.get(s.id); b.perch.dispose(); return [t.mode, b.perch.profileOf(t.profile).way, t.effort]; };
    await a.later(1000); s.setEffort('high'); s.setMode('plan'); same([s.wayWanted, s.effort, times(a, s.id), await later()], ['bedrock', 'high', { ...NEVER, mode: AT + 1000 }, ['plan', 'bedrock', '']]);
    await a.later(1000); Object.assign(s, { profile: 'b', wayWanted: '', chosenOn: 'b' }); a.perch.persist(); same([times(a, s.id), await later()], [{ ...NEVER, mode: AT + 1000, on: AT + 2000 }, ['plan', 'signIn', 'high']]); a.perch.dispose();
  });

  // VS Code on the desktop keeps the state of its window on the machine, and ends with it. Any other can lose the one
  // who looks at it, without a word
  for (const [how, x, files] of [['desktop', { uiKind: 1 }, false], ['SSH', { uiKind: 1, remote: 'ssh-remote+acme' }, true], ['browser', { remote: '127.0.0.1:8000' }, true]]) await check(`a window that is open so: ${how}`, async () => {
    const a = await browser(x), s = chat(a); s.setMode('plan'); same([a.perch.me.how, !!filed(a, s.id), s.pickedAt], [how, files, { ...NEVER, mode: AT }]); a.perch.dispose();
  });

  await check('a chat that another window goes on with', async () => {
    const a = await browser(), s = chat(a), t = chat(a, { resume: 'c2' }); s.setMode('plan'); const was = filed(a, s.id); await a.later(1000);
    for (const x of [s, t]) { x.yields('works (browser)'); x.setMode('acceptEdits'); } same([filed(a, s.id), filed(a, t.id)], [was, null]);
    // until he writes in it here: then it has what he picked before that, too, and when
    await a.later(1000); s.send('two'); await flush(); same([s.yielded, filed(a, s.id).modes, filed(a, t.id)], [false, { 'claude:c1': { mode: 'acceptEdits', at: AT + 1000 } }, null]);
    // that is a pick for the conversation that it was made in, also where the chat is in another by then
    s.yields('works (browser)'); await a.later(1000); s.setMode('plan'); for (const ev of [{ kind: 'clear' }, { kind: 'session', id: 'c9' }]) s.post(ev); await a.later(1000); s.send('three'); await flush(); same([filed(a, s.id).resume, filed(a, s.id).modes], ['c9', { 'claude:c1': { mode: 'plan', at: AT + 3000 } }]); a.perch.dispose();
  });

  await check('a chat that he closes', async () => {
    const a = await browser({ meter: { claudeDir: fs.mkdtempSync(path.join(os.tmpdir(), 'perch-records-')) } }), [s, t, u] = ['c1', 'c2', 'c4'].map((resume) => chat(a, { resume })); for (const x of [s, t, u]) x.setMode('plan');
    a.perch.closeSession(s.id); same([s, t, u].map((x) => !!filed(a, x.id)), [false, true, true]);
    // not that of one which another window has too, by the same id: it is that one's chat
    publishOpen(a.perch.openTabsDir(), { pid: process.ppid, window: 'works', how: 'browser', sessions: ['c2'], codex: [], tabs: [t.id], sharing: true }); a.perch.closeSession(t.id); a.perch.persist(); same([s, t, u].map((x) => !!filed(a, x.id)), [false, true, true]); a.perch.dispose();
  });

  // it goes as another window starts, as what waited in such a one does (waitStore.js), but not those of its own chats
  await check('left by a chat of long ago', async () => {
    const a = await browser(), s = chat(a), DAY = 86400, ids = [s.id, 'gone', 'new'], waits = ids.map((id) => path.join(storage(a), '..', 'waits', `${id}.json`)); s.setMode('plan'); for (const id of ids.slice(1)) put(a, id, '{}');
    fs.mkdirSync(path.dirname(waits[0]), { recursive: true }); for (const file of waits) fs.writeFileSync(file, '{}');
    for (const [i, days] of [91, 91, 89].entries()) for (const file of [fileOf(a, ids[i]), waits[i]]) fs.utimesSync(file, AT / 1000 - days * DAY, AT / 1000 - days * DAY);
    const b = await browser({ state: goes(a) }); same([ids.map((id) => !!filed(b, id)), waits.map((file) => fs.existsSync(file))], [[true, false, true], [true, false, true]]); for (const x of [a, b]) x.perch.dispose();
  });
}

// ---- what a window that comes later has of it

/** The models of the account `id` are listed in the window `a`. */
async function listed(a, id) { const p = a.perch.profileOf(id); a.perch.profileCatalog(p); await until(() => !a.perch.standsIn(p)); }
/** Everything that he can pick, in the chat `s` of the window `a`. */
async function picksAll(a, s) {
  s.setProfile('b', { alone: true }); await listed(a, 'b');
  s.setModel('opus'); s.setEffort('xhigh'); s.setFast(true); s.setMode('plan'); s.setIde(true); s.setPack('pstack'); await a.perch.setTitle(s, 'Notes of 1.2'); await flush();
}

async function whatComesBack() {
  await check('as it was saved', async () => {
    const a = await browser(), s = chat(a), t = chat(a, { resume: 'c2' }); await a.later(1000); await picksAll(a, s); const its = has(s), was = filed(a, s.id), { mtimeMs } = fs.statSync(fileOf(a, s.id));
    const b = await browser({ state: goes(a), at: AT + 5000 }), [s2, t2] = [s, t].map((x) => b.perch.get(x.id)); b.m.restorePanel(s.id, 'Notes of 1.2').fire({ type: 'ready' }); b.restored(); await b.later(1000); b.perch.persist();
    same([has(s2), s2.pickedAt, has(t2), t2.pickedAt], [its, s.pickedAt, has(t), NEVER]); same([filed(b, s.id), fs.statSync(fileOf(b, s.id)).mtimeMs, filed(b, t.id)], [was, mtimeMs, null], 'that is no pick made now'); for (const x of [a, b]) x.perch.dispose();
  });
  await check('as it was saved, on a copy', async () => {
    const a = await browser(), s = chat(a); s.setMode('plan'); await a.later(1000); does(s, 'copy k1'); const { mtimeMs } = fs.statSync(fileOf(a, s.id)); await a.later(1000);
    const b = await browser({ state: goes(a) }); b.perch.persist(); same([b.perch.get(s.id).agentSessionId, b.perch.get(s.id).mode, fs.statSync(fileOf(b, s.id)).mtimeMs], ['k1', 'plan', mtimeMs]); for (const x of [a, b]) x.perch.dispose();
  });

  await check('as he picked it since', async () => {
    const a = await browser(), s = chat(a), state = goes(a); await a.later(1000); await picksAll(a, s); const its = has(s);
    same([its.profile, its.alone, its.chosenOn, its.perBackend, its.model, its.effort, its.fast, its.mode, its.ide, its.pack, its.title, its.named], ['b', true, 'b', { a: { model: '', effort: '' } }, 'opus', 'xhigh', true, 'plan', true, 'pstack', 'Notes of 1.2', true]);
    // before its page is drawn, and where no list of models has come yet: that comes, and all stays
    let comes; const list = new Promise((r) => { comes = r; }), b = await browser({ state, at: AT + 5000, catalogs: { claude: () => list } }), t = b.perch.get(s.id), panel = b.m.restorePanel(s.id, 'Release notes'); panel.fire({ type: 'ready' });
    const shown = () => { const [tab] = panel.got.findLast((m) => m.type === 'tabs').tabs; return [panel.title, tab.title, tab.mode, tab.ide, tab.profile.id, tab.model, tab.effort, tab.fast, tab.pack]; }, SHOWS = ['Notes of 1.2', 'Notes of 1.2', 'plan', true, 'b', 'opus', 'xhigh', true, 'pstack'];
    same([t.standIn(), has(t), t.pickedAt, shown(), lines(t)], [true, its, s.pickedAt, SHOWS, []]); comes(CLAUDE); await until(() => !t.standIn()); await flush(); same([has(t), t.pickedAt, shown(), lines(t)], [its, s.pickedAt, SHOWS, []]);
    // the next one has it from what this one has saved, the file gone or not
    fs.rmSync(fileOf(b, s.id)); b.perch.persist(); const c = await browser({ state: goes(b) }); same([has(c.perch.get(s.id)), c.perch.get(s.id).pickedAt], [its, s.pickedAt]); for (const x of [a, b, c]) x.perch.dispose();
  });

  // each of the five by itself, so that what he picked here last stands beside what he picked there last
  await check('each by its own time', async () => {
    const a = await browser(), s = chat(a); await a.later(1000); await picksAll(a, s); const here = goes(a), [mine] = here['perch.sessions.v1'].sessions;
    const OTHERS = { mode: { mode: 'acceptEdits' }, name: { title: 'Of the parsers' }, ide: { ide: false }, on: { profile: 'a', alone: false, chosenOn: 'a', perBackend: {}, model: 'old', effort: 'low', fast: false }, pack: { pack: 'superpowers', packTold: 'superpowers' } };
    const of = (parts) => Object.assign(has(s), ...parts.map((part) => OTHERS[part])), theirs = of(Object.keys(NEVER));
    for (const parts of [[], ['mode'], ['name'], ['ide'], ['on'], ['pack'], ['mode', 'pack'], Object.keys(NEVER)]) for (const [ms, taken] of [[1, parts], [0, []], [-1, []]]) {
      const pickedAt = { ...mine.pickedAt, ...Object.fromEntries(parts.map((part) => [part, mine.pickedAt[part] + ms])) }; put(a, s.id, asFiled(theirs, pickedAt)); const b = await browser({ state: here }), t = b.perch.get(s.id);
      same([parts, ms, has(t), t.pickedAt], [parts, ms, of(taken), taken.length ? pickedAt : mine.pickedAt]); b.perch.dispose();
    }
    // what an older version has saved, or something odd, says no time: then what is filed is newer
    put(a, s.id, asFiled(theirs, mine.pickedAt)); for (const pickedAt of [undefined, null, 7, { mode: 'now' }]) { const older = goes(a); older['perch.sessions.v1'].sessions[0].pickedAt = pickedAt; const b = await browser({ state: older }); same(has(b.perch.get(s.id)), theirs); b.perch.dispose(); }
    a.perch.dispose();
  });

  // two windows with the chat, and he picks in both: neither loses what was picked in the other, in the file
  await check('picked in both', async () => {
    const a = await browser(), s = chat(a), b = await browser({ state: goes(a) }), t = b.perch.get(s.id), its = () => { const { modes, model: m, title } = filed(a, s.id); return [modes['claude:c1'].mode, m, title, times(a, s.id)]; };
    await a.later(1000); s.setMode('acceptEdits'); await b.later(2000); t.setModel('opus'); same([its(), t.mode], [['acceptEdits', 'opus', 'Release notes', { ...NEVER, mode: AT + 1000, on: AT + 2000 }], 'default'], 'the chat has that once the other lets go of it');
    await a.later(2000); await a.perch.setTitle(s, 'Notes of 1.2'); same(its(), ['acceptEdits', 'opus', 'Notes of 1.2', { ...NEVER, name: AT + 3000, mode: AT + 1000, on: AT + 2000 }]); await b.later(2000); t.setMode('plan'); same(its()[0], 'plan');
    // nor is a mode of one of them put back as the other files something else
    await a.later(2000); s.setIde(true); same([s.mode, filed(a, s.id).ide, filed(a, s.id).modes], ['acceptEdits', true, { 'claude:c1': { mode: 'plan', at: AT + 4000 } }]);
    // also where the other has a /clear on its way, and so one for that conversation beside the one for the next
    const NEXT = { mode: 'auto', at: AT + 5000 }; does(s, '/clear'); s.setMode('auto'); same(filed(a, s.id).modes, { 'claude:c1': { mode: 'plan', at: AT + 4000 }, 'claude:/clear': NEXT }); await b.later(2000); t.setMode('acceptEdits'); await a.later(2000); s.setIde(false);
    same([filed(a, s.id).ide, filed(a, s.id).modes], [false, { 'claude:c1': { mode: 'acceptEdits', at: AT + 6000 }, 'claude:/clear': NEXT }]); for (const x of [a, b]) x.perch.dispose();
  });

  // he goes on to something else in it there: what it sees of the editor, what it runs on and its pack hold for the
  // old conversation too. Its name is the new one's, and what that one's agent was told of the pack, this one's wasn't.
  // After a change of vendor none of it does. The mode that he had picked for the old conversation does, after either
  await check('in another conversation, or with the other agent', async () => {
    const a = await browser(), s = chat(a), state = goes(a); knobs.results = true;
    try { await a.later(1000); await picksAll(a, s); s.send('one'); await flush(); s.post({ kind: 'clear' }); s.agent.cleared('c9'); await flush(); s.send('another job'); await flush(); } finally { delete knobs.results; }
    same([filed(a, s.id).resume, s.packTold], ['c9', 'pstack']); const b = await browser({ state }), t = b.perch.get(s.id); same([has(t), t.pickedAt], [{ ...has(s), title: 'Release notes', packTold: 'trivialpowers' }, { ...s.pickedAt, name: 0 }]); b.perch.dispose();
    await a.later(1000); s.switchVendor('codex', {}); await until(() => s.kind === 'codex'); s.setMode('read-only'); await a.perch.setTitle(s, 'In Codex');
    same([filed(a, s.id).kind, filed(a, s.id).modes, filed(a, s.id).pickedAt], ['codex', { 'claude:c1': { mode: 'plan', at: AT + 1000 }, 'codex:': { mode: 'read-only', at: AT + 2000 } }, { name: AT + 2000, ide: AT + 1000, on: AT + 2000, pack: AT + 1000 }]);
    const c = await browser({ state }), u = c.perch.get(s.id); same([u.kind, u.title, u.mode, u.ide, u.profile, u.model, u.pack, u.pickedAt], ['claude', 'Release notes', 'plan', false, 'a', '', 'trivialpowers', { ...NEVER, mode: AT + 1000 }]); for (const x of [a, c]) x.perch.dispose();
  });

  // one that is empty where it was saved: the name that its first message gave it there is of that conversation
  await check('an empty chat', async () => {
    const a = await browser(), [s, t] = [chat(a, { resume: undefined, title: undefined, named: undefined }), chat(a, { resume: undefined, title: undefined, named: undefined })], state = goes(a), were = [s.title, t.title]; await a.later(1000);
    s.send('Compare the two parsers'); await a.perch.setTitle(t, 'Parsers'); await flush(); same([s.title, filed(a, s.id).resume, t.title, filed(a, t.id).resume], ['Compare the two parsers', s.agentSessionId, 'Parsers', null]);
    const b = await browser({ state }), [s2, t2] = [s, t].map((x) => b.perch.get(x.id)); same([s2.title, s2.titled, t2.title, t2.titled, t2.named], [were[0], false, 'Parsers', true, true]); for (const x of [a, b]) x.perch.dispose();
  });
}

// ---- its mode, which he picks for the conversation that the chat is on

/** Each vendor's modes, by what its agent may do with nobody's yes, the least first: as much in Plan as in Ask. */
const LEAST_FIRST = { claude: [['default', 'plan'], ['acceptEdits'], ['auto'], ['bypassPermissions']], codex: [['read-only'], ['workspace-write'], ['danger-full-access']] };
const ASK = 'default', EDITS = 'acceptEdits', BYPASS = 'bypassPermissions', READ_ONLY = 'read-only', WORKSPACE = 'workspace-write', FULL = 'danger-full-access';
/** A chat goes on in the conversation `id`, as it does after a /clear. */
const clears = (s, id) => { for (const ev of [{ kind: 'clear' }, { kind: 'session', id }]) s.post(ev); };
/** What he does with a chat: he goes over to the other agent, or picks a mode; or a conversation begins in it, whose id
 *  comes behind: with his first message, `says`, after a /clear, or as a `copy` of the one that it was on (note 230). A
 *  /clear with no id is only sent, and is on its way till one comes with it, or `nothing` does. The window `saves` its
 *  chats at each of these but those two. */
function does(s, step) {
  const [what, id] = step.split(' ');
  if (what in LEAST_FIRST) same([s.switchVendor(what, {}), s.kind], [true, what]);
  else if (what === 'says') for (const ev of [{ kind: 'user', text: 'one' }, { kind: 'session', id }]) s.post(ev);
  else if (what === '/clear' && !id) s.turnMessages.push({ composed: { text: '/clear' } });
  else if (what === 'nothing') s.turnMessages = [];
  else if (what === 'saves') s.view.persist();
  else if (what === '/clear') clears(s, id);
  else if (what === 'copy') { s.copying = { of: s.agentSessionId }; s.post({ kind: 'session', id }); s.copying = null; }
  else s.setMode(step);
}
/** The modes in a chat's file, by their conversations. */
const modesOf = (a, s) => Object.fromEntries(Object.entries(filed(a, s.id)?.modes || {}).map(([key, { mode }]) => [key, mode]));

async function itsMode() {
  // what he does at his desk once the browser has gone, which had the chat in `was`, on the conversation c1 or with
  // nothing said in it. A mode in which the agent may do more is that of its conversation alone, the one that began with
  // his next message if none had. One in which it may do less is the old conversation's too, and so is what he had
  // picked for that before, whatever came after. A copy is the same conversation. And to go to the other agent is no pick.
  // (He gave the chat no name: that would be on its way to the record of each new conversation, which is filed too)
  for (const [name, resume, was, steps, files, is] of [
    ['a /clear, and Bypass', 'c1', ASK, ['/clear c9', BYPASS], { 'claude:c9': BYPASS }, ASK],
    ['Ask, a /clear, and Bypass', 'c1', BYPASS, [ASK, '/clear c9', BYPASS], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    ['a /clear, and Ask', 'c1', BYPASS, ['/clear c9', ASK], { 'claude:c1': BYPASS, 'claude:c9': ASK }, ASK],
    ['Bypass, and a /clear', 'c1', ASK, [BYPASS, '/clear c9'], { 'claude:c1': BYPASS }, BYPASS],
    ['Ask, and the other agent', 'c1', BYPASS, [ASK, 'codex'], { 'claude:c1': ASK }, ASK],
    ['Ask, the other agent, and Full access', 'c1', BYPASS, [ASK, 'codex', FULL], { 'claude:c1': ASK, 'codex:': FULL }, ASK],
    ['Bypass, the other agent, and Read only', 'c1', ASK, [BYPASS, 'codex', READ_ONLY], { 'claude:c1': BYPASS, 'codex:': READ_ONLY }, BYPASS],
    ['the other agent, back, and Ask', 'c1', BYPASS, ['codex', 'claude', ASK], { 'claude:c1': ASK }, ASK],
    ['the other agent, and back', 'c1', BYPASS, ['codex', 'claude'], { 'claude:c1': BYPASS }, BYPASS],
    ['Bypass, with nothing said', undefined, ASK, [BYPASS], { 'claude:': BYPASS }, BYPASS],
    ['Bypass, and the first message', undefined, ASK, [BYPASS, 'says c5'], { 'claude:c5': BYPASS }, ASK],
    ['the first message, and Bypass', undefined, ASK, ['says c5', BYPASS], { 'claude:c5': BYPASS }, ASK],
    ['Bypass, the first message, and a /clear', undefined, ASK, [BYPASS, 'says c5', '/clear c9'], { 'claude:c5': BYPASS }, ASK],
    ['Ask, and the first message', undefined, BYPASS, [ASK, 'says c5'], { 'claude:c5': ASK }, ASK],
    ['a copy, and Bypass', 'c1', ASK, ['copy k1', BYPASS], { 'claude:c1': BYPASS }, BYPASS],
    ['Bypass, and a copy', 'c1', ASK, [BYPASS, 'copy k1'], { 'claude:c1': BYPASS }, BYPASS],
    ['a copy of a copy, and Bypass', 'c1', ASK, ['copy k1', 'copy k2', BYPASS], { 'claude:c1': BYPASS }, BYPASS],
    ['a copy, Ask, a /clear, and Bypass', 'c1', BYPASS, ['copy k1', ASK, '/clear c9', BYPASS], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    // he went on with the other agent in between: the chat has a stretch for each time
    ['a copy, the other agent, back, a copy of that, and Bypass', 'c1', ASK, ['copy k1', 'codex', 'says t5', 'claude', 'copy k2', BYPASS], { 'claude:c1': BYPASS }, BYPASS],
    ['a copy, the other agent, back, a /clear, and Bypass', 'c1', ASK, ['copy k1', 'codex', 'says t5', 'claude', '/clear c9', BYPASS], { 'claude:c9': BYPASS }, ASK],
    // one that he picks behind a /clear is for what that brings; and for the conversation before it, whose turn can run
    // still, only where the agent may do less in it. That one has the least of them, then, whatever he picks after it
    ['Bypass behind a /clear', 'c1', ASK, ['/clear', BYPASS, '/clear c9'], { 'claude:c9': BYPASS }, ASK],
    ['Plan behind a /clear', 'c1', ASK, ['/clear', 'plan', '/clear c9'], { 'claude:c9': 'plan' }, ASK],
    ['Plan behind a /clear, and Bypass after it', 'c1', ASK, ['/clear', 'plan', '/clear c9', BYPASS], { 'claude:c9': BYPASS }, ASK],
    ['Ask behind a /clear, and Bypass after it', 'c1', BYPASS, ['/clear', ASK, '/clear c9', BYPASS], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    ['Ask, Edits and Bypass behind a /clear', 'c1', BYPASS, ['/clear', ASK, EDITS, BYPASS, '/clear c9'], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    ['Edits and Ask behind a /clear, and Bypass after it', 'c1', BYPASS, ['/clear', EDITS, ASK, '/clear c9', BYPASS], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    ['Ask behind a /clear on a copy, and Bypass after it', 'c1', BYPASS, ['copy k1', '/clear', ASK, '/clear c9', BYPASS], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    ['Ask behind a /clear that comes to nothing, and Bypass after the next one', 'c1', BYPASS, ['/clear', ASK, 'nothing', '/clear', '/clear c9', BYPASS], { 'claude:c1': ASK, 'claude:c9': BYPASS }, ASK],
    ['Bypass behind a /clear that comes to nothing', 'c1', ASK, ['/clear', BYPASS, 'nothing', 'saves'], { 'claude:c1': BYPASS }, BYPASS],
    // both are sent before the first conversation has its id, and that says it once the /clear waits behind it
    ['Edits, and Bypass behind the first message and a /clear', undefined, ASK, [EDITS, '/clear', BYPASS, 'says c5', '/clear c9'], { 'claude:c5': EDITS, 'claude:c9': BYPASS }, ASK],
    ['Ask, and Bypass behind the first message and a /clear', undefined, BYPASS, [ASK, '/clear', BYPASS, 'says c5', '/clear c9'], { 'claude:c5': ASK, 'claude:c9': BYPASS }, BYPASS],
  ]) await check(name, async () => {
    const a = await browser(), s = chat(a, { resume, named: undefined }); s.setMode(was); const state = goes(a);
    for (const step of steps) { await a.later(1000); does(s, step); await flush(); }
    const b = await browser({ state }), t = b.perch.get(s.id), file = filed(a, s.id); same([modesOf(a, s), file.kind, file.resume], [files, s.kind, s.agentSessionId]); same([t.kind, t.agentSessionId, t.mode], ['claude', resume || null, is]); for (const x of [a, b]) x.perch.dispose();
  });

  // the same with the window that he opens then: what the browser had `saved`, what he did at his `desk`, what he does
  // `there`, and at his desk again, where the window before still has the chat, till it has that no more. The chat is
  // on the conversation c1. How it is in the end there, or, where that is said, at his desk
  for (const [name, saved, desk, there, again, is, atDesk] of [
    // the browser had never had it with Codex
    ['Codex in Read only', [], ['codex', READ_ONLY], ['codex'], [], READ_ONLY],
    ['Codex in Read only, with a message', [], ['codex', READ_ONLY, 'says t5'], ['codex'], [], READ_ONLY],
    ['Codex in Full access', [], ['codex', FULL], ['codex'], [], FULL],
    ['Codex in Full access, with a message', [], ['codex', FULL, 'says t5'], ['codex'], [], WORKSPACE],
    ['Codex, with nothing picked', [], ['codex', 'says t5'], ['codex'], [], WORKSPACE],
    // or with nothing said in it there
    ['Read only there, then Full access and a message', ['codex', READ_ONLY, 'claude'], ['codex', FULL, 'says t5', 'claude'], ['codex'], [], READ_ONLY],
    ['Read only in the new window, then Full access and a message', [], ['/clear c9'], ['codex', READ_ONLY], ['codex', FULL, 'says t5'], READ_ONLY],
    ['Read only in the new window, then a message and Full access', [], ['/clear c9'], ['codex', READ_ONLY], ['codex', 'says t5', FULL], READ_ONLY],
    // where he only goes to an agent, he picks nothing
    ['Read only in the new window, then Codex', [], ['/clear c9'], ['codex', READ_ONLY], ['codex'], READ_ONLY],
    ['Read only at his desk, Codex in the new window, then there', [], ['/clear c9', 'codex', READ_ONLY, 'claude'], ['codex'], ['codex'], READ_ONLY, true],
    ['Bypass in the new window, then back to Claude', [], ['/clear c9', 'codex'], [BYPASS], ['claude'], BYPASS],
    ['Edits at his desk, a message to Codex in Read only in the new window, then Codex there', [], [EDITS], ['codex', READ_ONLY, 'says t5'], ['codex'], READ_ONLY, true],
    // a copy is found by the conversation that it is one of, also as he goes back to it, and where the browser had it
    ['a copy in Ask, and Codex', [BYPASS, 'codex'], ['claude', 'copy k1', ASK, 'codex'], ['claude'], [], ASK],
    ['a copy, Codex, and Bypass in the new window', [], ['copy k1', 'codex'], [BYPASS], ['claude'], BYPASS, true],
    ['a copy in the browser, then Bypass', ['copy k1'], [BYPASS], [], [], BYPASS],
    ['a copy in the browser, then Bypass beside the new window', ['copy k1'], [], [], [BYPASS], BYPASS],
    ['a copy in the browser and Codex, then Bypass', ['copy k1', 'codex'], ['claude', BYPASS, 'codex'], ['claude'], [], BYPASS],
    // he had sent a /clear in the browser, and picked behind it: that is for what comes of it, once it runs at his desk,
    // and as long as it waits there. Where nothing comes of it, it is for the conversation that the chat is on
    ['Bypass behind a /clear in the browser', ['/clear', BYPASS], ['/clear c9'], [], [], ASK],
    ['Bypass behind a /clear in the browser, then Edits', ['/clear', BYPASS], ['/clear c9', EDITS], [], [], ASK],
    ['Bypass behind a /clear in the browser that still waits', ['/clear', BYPASS], [], [], [], ASK],
    ['Bypass behind a /clear in the browser, of which nothing comes', ['/clear', BYPASS], ['nothing', 'saves'], [], [], BYPASS],
    ['Ask behind a /clear in the browser, then Bypass', [BYPASS, '/clear', ASK], ['/clear c9', BYPASS], [], [], ASK],
    ['Bypass behind a /clear in the browser, then Edits for the old one', ['/clear', BYPASS], ['/clear c9'], [EDITS], [], EDITS],
    // the conversation before it is in the mode that he picked for it last, in whichever window
    ['Ask in the new window, then Edits behind a /clear at his desk', [BYPASS], [], [ASK], ['/clear', EDITS], ASK],
    ['Bypass in the new window, then Ask and Bypass behind a /clear at his desk', ['plan'], [], [BYPASS], ['/clear', ASK, BYPASS], ASK],
    // also where the new window has kept the mode of before a /clear that is lost, or of which nothing comes there: it
    // saves neither
    ['Edits behind a /clear in the browser, then Ask behind it at his desk, and Bypass after it', [BYPASS, '/clear', EDITS], [], [], [ASK, '/clear c9', BYPASS], ASK],
    ['Ask behind a /clear in the browser, which he takes back at his desk, then Bypass', [BYPASS, '/clear', ASK], [], [], ['nothing', BYPASS], BYPASS],
    ['Bypass behind a /clear in the new window, of which nothing comes', [], [], ['/clear', BYPASS, 'nothing'], [], BYPASS],
    ['Bypass behind a /clear in the new window, of which nothing comes, then Ask at his desk, a /clear and Bypass', [EDITS], [], ['/clear', BYPASS, 'nothing'], [ASK, '/clear c9', BYPASS], ASK],
  ]) await check(name, async () => {
    const a = await browser(), s = chat(a), windows = [a], all = async (x, steps) => { for (const step of steps) { for (const w of windows) await w.later(1000); does(x, step); await flush(); } };
    await all(s, saved); const state = goes(a); await all(s, desk); const b = await browser({ state, at: a.perch.now() }), t = b.perch.get(s.id); windows.push(b); await all(t, there); await all(s, again); t.takePicks();
    // and none is filed that its agent hasn't got
    same([(atDesk ? s : t).mode, Object.entries(modesOf(a, s)).filter(([key, mode]) => !LEAST_FIRST[key.split(':')[0]].flat().includes(mode))], [is, []]); for (const x of windows) x.perch.dispose();
  });

  /** A window with a chat for each of `cases`, with what is filed of it; and those chats in one that comes later. Where
   *  each had gone on with the other agent, `left`, he goes back from that one there. */
  async function later(cases, left = false) {
    const a = await browser(), all = cases.map(({ kind = 'claude', mine }) => { const s = chat(a, { kind }); s.setMode(mine); if (left) s.switchVendor('codex', {}); return s; }), state = goes(a);
    cases.forEach(({ kind = 'claude', modes }, i) => put(a, all[i].id, { ...asFiled(has(all[i]), NEVER), kind, modes })); const b = await browser({ state }), got = all.map((s) => { const t = b.perch.get(s.id); if (left) t.switchVendor('claude', {}); return [t.mode, t.pickedAt]; }); for (const x of [a, b]) x.perch.dispose();
    return got;
  }
  await check('every two modes', async () => {
    // those that the settings offer, which the footer's menu has in the same order: a new one is to have its place above
    const a = await browser(), [{ properties }] = [].concat(require('../package.json').contributes.configuration);
    for (const [kind, setting] of [['claude', 'agents.claude.permissionMode'], ['codex', 'agents.codex.sandboxMode']]) {
      const s = chat(a, { kind }), { panel } = a.perch.panels.get(s.id), all = properties[setting].enum; panel.fire({ type: 'ready' }); panel.fire({ type: 'frame', focused: 1 }); same([panel.got.findLast((m) => m.type === 'tabs').tabs[0].modes, LEAST_FIRST[kind].flat().sort()], [all, [...all].sort()]);
    }
    a.perch.dispose();
    for (const [kind, groups] of Object.entries(LEAST_FIRST)) for (const conversation of ['c1', 'c9', '']) {
      const ranks = groups.flatMap((group, i) => group.map((mode) => [mode, i])), pairs = ranks.flatMap(([mine, i]) => ranks.map(([theirs, j]) => ({ kind, mine, theirs, taken: conversation === 'c1' || j < i })));
      const got = await later(pairs.map((x) => ({ ...x, modes: { [`${kind}:${conversation}`]: { mode: x.theirs, at: AT + 1000 } } })));
      pairs.forEach(({ mine, theirs, taken }, i) => { const [mode, { mode: at }] = got[i]; same([kind, conversation, mine, theirs, mode, at === AT + 1000], [kind, conversation, mine, theirs, taken ? theirs : mine, taken]); });
    }
  });
  // its own was picked at AT. Of those for this conversation the last counts, and of the others only the last of all
  await check('which one counts', async () => {
    const cases = [
      [{}, EDITS, 0], [{ c1: [BYPASS, 1] }, BYPASS, 1], [{ c1: [BYPASS, 0] }, EDITS, 0], [{ c1: [BYPASS, -1] }, EDITS, 0], [{ c9: [ASK, 1] }, ASK, 1], [{ c9: [ASK, 0] }, EDITS, 0], [{ c9: [ASK, -1] }, EDITS, 0],
      [{ c8: [ASK, 2], c9: [BYPASS, 3] }, EDITS, 0], [{ c8: [BYPASS, 3], c9: [ASK, 2] }, EDITS, 0], [{ c8: [ASK, 3], c9: [BYPASS, 2] }, ASK, 3], [{ c8: [BYPASS, 2], c9: [ASK, 3] }, ASK, 3],
      [{ c1: [BYPASS, 2], c9: ['auto', 3] }, 'auto', 3], [{ c9: ['auto', 3], c1: [BYPASS, 2] }, 'auto', 3], [{ c1: [BYPASS, 3], c9: [ASK, 2] }, BYPASS, 3], [{ c1: [ASK, 2], c9: ['auto', 3] }, ASK, 2], [{ c1: [BYPASS, -1], c9: ['auto', 3] }, EDITS, 0], [{ c9: [ASK, 3], c1: [BYPASS, 3] }, BYPASS, 3],
      [{ 'codex:c1': ['read-only', 3] }, EDITS, 0], [{ c9: [ASK, 2], 'codex:c1': ['read-only', 3] }, ASK, 2],
    ];
    const chats = cases.map(([picked]) => ({ mine: EDITS, modes: Object.fromEntries(Object.entries(picked).map(([key, [mode, ms]]) => [key.includes(':') ? key : `claude:${key}`, { mode, at: AT + ms }])) })), [got, back] = [await later(chats), await later(chats, true)];
    // (the settings that he goes back to count as picked: `on`)
    cases.forEach(([picked, is, ms], i) => { const its = { ...NEVER, mode: AT + ms }; same([picked, ...got[i], back[i][0], { ...back[i][1], on: 0 }], [picked, is, its, is, its]); });
  });

  // what he picks before the first message is that one's, when it was picked, also where the window has started again
  // before it, or can file nothing as it goes. What was picked in another window for the chat, with nothing said in it
  // there, is no pick of this one's: it stays as it is
  await check('before the first message', async () => {
    const a = await browser(), s = chat(a, { resume: undefined }); s.setMode(BYPASS); const b = await browser({ state: goes(a), at: AT + 1000 }), t = b.perch.get(s.id); t.send('one'); await flush();
    assert.ok(t.agentSessionId); same([filed(b, s.id).modes, t.pickedAt.mode], [{ [`claude:${t.agentSessionId}`]: { mode: BYPASS, at: AT } }, AT]);
    for (const before of [[BYPASS, 'yields'], ['yields', BYPASS]]) {
      const u = chat(a, { resume: undefined }); for (const step of before) if (step === 'yields') u.yields('works (browser)'); else u.setMode(step);
      does(u, 'says c5'); same(modesOf(a, u), before[0] === BYPASS ? { 'claude:': BYPASS } : {}); u.yielded = false; a.perch.persist(); same(modesOf(a, u), { 'claude:c5': BYPASS });
    }
    const u = chat(a, { resume: undefined }); u.setIde(true); put(a, u.id, { ...filed(a, u.id), modes: { 'claude:': { mode: BYPASS, at: AT + 1000 } } }); does(u, 'says c5'); same(modesOf(a, u), { 'claude:': BYPASS });
    // nor with a /clear behind that message, before the conversation has its id: his own pick stays that one's. Where
    // nothing comes of either, he has picked for the first conversation still
    const [v, w] = [1, 2].map(() => chat(a, { resume: undefined })), look = (x) => [modesOf(a, x), x.pickedAt.before], PLAN = { mode: 'plan', at: AT }, all = (x, steps) => { for (const step of steps) does(x, step); };
    for (const x of [v, w]) x.setMode('plan'); await a.later(1000); put(a, v.id, { ...filed(a, v.id), modes: { 'claude:': { mode: EDITS, at: AT + 500 } } }); all(v, ['/clear', BYPASS, 'says c5']); same(look(v), [{ 'claude:': EDITS, 'claude:c5': 'plan', 'claude:/clear': BYPASS }, PLAN]);
    all(w, ['/clear', BYPASS]); same(look(w), [{ 'claude:': 'plan', 'claude:/clear': BYPASS }, PLAN]); all(w, ['nothing', 'saves']); same(look(w), [{ 'claude:': BYPASS }, undefined]); for (const x of [a, b]) x.perch.dispose();
  });

  // Claude Code says after a /clear that another conversation has begun, and only once it has started, if it has to. What
  // he picks until then is for that one, or, with a second /clear behind it, for the one after that. Where the /clear
  // came to nothing, it is for the conversation that the chat is on, as it is behind any other message
  await check('a /clear that is on its way', async () => {
    const a = await browser(), CHATS = [[['/clear', '/clear']], [['one', '/clear'], { resume: undefined }], [['/clear']], [['/reset']], [['/new now']], [['go on', '/cleared']], [['/clear', '/clear'], { kind: 'codex' }]], all = CHATS.map(([, x]) => chat(a, x)), state = goes(a), [s, first, ...others] = all, codex = others.pop(), plain = others.pop();
    knobs.hold = true; try { CHATS.forEach(([texts], i) => { for (const text of texts) all[i].send(text); }); await flush(); } finally { delete knobs.hold; }
    for (const t of [s, first, ...others]) { t.setMode(BYPASS); same([!!t.agentSessionId, modesOf(a, t)], [true, { 'claude:/clear': BYPASS }]); }
    // neither the old conversation has that in the later window nor, where the browser had it with nothing said, the chat itself
    const b = await browser({ state }); same([s, first].map((t) => { const { agentSessionId, mode } = b.perch.get(t.id); return [agentSessionId, mode]; }), [['c1', ASK], [null, ASK]]);
    s.agent.cleared('c8'); same([s.agentSessionId, modesOf(a, s)], ['c8', { 'claude:/clear': BYPASS }], 'the second one is on its way still');
    s.agent.cleared('c9'); same(modesOf(a, s), { 'claude:c9': BYPASS }); s.setMode('auto'); same([s.busy, modesOf(a, s)], [true, { 'claude:c9': 'auto' }], 'none is, though the turn runs on');
    // it comes to nothing as its window starts again, too, and the chat is in the mode of the conversation that it is on
    const c = await browser({ state: goes(a) }), again = c.perch.get(others[0].id); again.setIde(!again.ide); same([again.mode, again.pickedAt, modesOf(c, again)], [ASK, { ...NEVER, ide: AT }, { 'claude:/clear': BYPASS }]);
    for (const t of others) { t.agent.emit({ kind: 'busy', busy: false }); same([t.agentSessionId, modesOf(a, t)], ['c1', { 'claude:c1': BYPASS }]); }
    plain.setMode(BYPASS); codex.setMode(FULL); same([plain, codex].map((t) => modesOf(a, t)), [{ 'claude:c1': BYPASS }, { 'codex:c1': FULL }]); for (const w of [a, b, c]) w.perch.dispose();
  });
  // it is on its way no more as he takes it back. And it is already while it waits here to be sent (send), as where the
  // chat goes to another account first, till it is with its agent or back in the box
  await check('a /clear that he takes back, or that is still to be sent', async () => {
    const a = await browser(), [s, t, u, v] = ['c1', 'c2', 'c4', 'c5'].map((resume) => chat(a, { resume })); knobs.hold = true;
    try {
      for (const text of ['/clear', '/clear']) s.send(text); await flush(); s.agent.cleared('c8'); await s.unqueue(s.turnMessages[1].qid); s.setMode(BYPASS); same(modesOf(a, s), { 'claude:c8': BYPASS });
      // what he had picked behind it is for the conversation that the chat is on, as soon as he has it back
      for (const text of ['go on', '/clear']) v.send(text); await flush(); v.setMode(BYPASS); same(modesOf(a, v), { 'claude:/clear': BYPASS }); await v.unqueue(v.turnMessages[1].qid); same([v.busy, modesOf(a, v)], [true, { 'claude:c5': BYPASS }]);
      for (const [x, gets, files] of [[t, true, { 'claude:c9': BYPASS }], [u, false, { 'claude:c4': BYPASS }]]) {
        let ends; const moves = [null, new Promise((r) => { ends = r; })], is = () => { a.perch.persist(); return [x.agent?.sent.length, modesOf(a, x)]; }; x.settleAccount = () => moves.shift() || null; x.sendWait = Promise.resolve();
        for (const text of ['go on', '/clear', 'one']) x.send(text); x.setMode(BYPASS); same(is(), [undefined, { 'claude:/clear': BYPASS }]); await flush(); same(is(), [1, { 'claude:/clear': BYPASS }], 'the message before it has gone');
        if (!gets) x.profile = 'gone'; ends(); await until(() => !x.sendWait); same(is(), gets ? [3, { 'claude:/clear': BYPASS }] : [1, files]); x.agent.cleared('c9'); same(is()[1], files);
      }
    } finally { delete knobs.hold; }
    a.perch.dispose();
  });

  // while it is on its way, the chat is on the old conversation still: so its window saves both modes, each with its time.
  // On the desktop too, where nothing is filed. What is odd is left there
  await check('a window that starts again with a /clear on its way', async () => {
    for (const [uiKind, files] of [[1, []], [2, ['claude:/clear', 'claude:c1']]]) {
      const a = await browser({ uiKind }), s = chat(a), saved = () => goes(a)['perch.sessions.v1'].sessions[0]; s.setMode(EDITS); does(s, '/clear'); await a.later(1000); s.setMode(BYPASS);
      const OLD = { mode: EDITS, at: AT }, OWN = { ...NEVER, mode: AT + 1000 }; same([Object.keys(modesOf(a, s)).sort(), saved().mode, saved().pickedAt, filed(a, s.id)?.pickedAt], [files, BYPASS, { ...OWN, before: OLD }, files.length ? { name: 0, ide: 0, on: 0, pack: 0 } : undefined]);
      const again = async (before) => { const state = structuredClone(goes(a)); state['perch.sessions.v1'].sessions[0].pickedAt.before = before; fs.rmSync(fileOf(a, s.id), { force: true }); const b = await browser({ uiKind, state }), t = b.perch.get(s.id); b.perch.dispose(); return [t.mode, t.pickedAt]; };
      // each by itself makes the one before it another: the mode, or when it was picked
      for (const before of [OLD, { ...OLD, at: AT + 1000 }, { mode: BYPASS, at: AT }]) same(await again(before), [before.mode, { ...NEVER, mode: before.at }]); for (const odd of [undefined, null, 7, {}, { mode: EDITS }, { at: AT }, { ...OLD, at: -1 }, { ...OLD, mode: 'yolo' }, { ...OLD, mode: WORKSPACE }]) same([odd, ...await again(odd)], [odd, BYPASS, OWN]);
      // it is on its way no more: what the chat is in is its own from then on
      does(s, 'nothing'); s.setIde(true); same(saved().pickedAt, { ...OWN, ide: AT + 1000 }); a.perch.dispose();
    }
    // and with all of it picked at one time: the last one counts for each of the two, and what he hasn't picked for either isn't filed
    const a = await browser(), [s, t] = ['c1', 'c2'].map((resume) => chat(a, { resume })); s.setMode(BYPASS); for (const x of [s, t]) { does(x, '/clear'); x.setIde(true); } same([s.pickedAt.before, t.pickedAt.before], [undefined, undefined], 'nothing is picked behind it yet');
    for (const mode of [EDITS, ASK, BYPASS]) s.setMode(mode); t.setMode(BYPASS); same([s, t].map((x) => modesOf(a, x)), [{ 'claude:c1': ASK, 'claude:/clear': BYPASS }, { 'claude:/clear': BYPASS }]);
    // what is filed for the old one can be older than what he picked for it here, where this window could file nothing since
    const u = chat(a, { resume: 'c4' }); u.setMode(BYPASS); u.yields('works (browser)'); await a.later(1000); for (const step of [ASK, '/clear', EDITS]) does(u, step); same([modesOf(a, u), u.pickedAt.before], [{ 'claude:c4': BYPASS }, { mode: ASK, at: AT + 1000 }]); a.perch.dispose();
  });
  // as he goes to the other agent, the /clear goes back in the box
  await check('the other agent, with a /clear on its way', async () => {
    const a = await browser(), s = chat(a); does(s, '/clear'); s.setMode(BYPASS); same(s.pickedAt.before, { mode: ASK, at: 0 }); s.turnMessages = []; s.switchVendor('codex', {}); same([s.kind, s.pickedAt.before], ['codex', undefined]); a.perch.dispose();
  });
  // a chat that waits for an account has its /clear still as its window starts again. So it is in the mode that he picked
  // for what comes of that, and stays so as another window has the chat no more: from there it takes only one in which
  // its agent may do less, whichever conversation that is for, as what is filed for one to come can be of a /clear of
  // long ago. Where he picked none behind the /clear, its wait is over, or had no /clear, it is in the mode of the
  // conversation that it is on. So is the one in the window before, as another goes on with its wait, and the /clear;
  // and its next process there runs in that, and may do nothing that the last one was allowed
  await check('a /clear in a chat that waits for an account', async () => {
    const { HOME } = process.env, limit = { of: 'limit', limit: 'five_hour', model: '', ends: AT + 3600e3, code: '' }; process.env.HOME = newHome({ b: 'personal', c: 'personal' }, []); Object.assign(knobs, { hold: true, results: true });
    try {
      // what he had picked before it and behind it, what is filed since, and the chat then: its mode, and the one before.
      // `left`: its mode in the window before, once the other goes on with the wait, where that isn't the one before
      // `wait`: what became of its wait since, by that one's own file: it is over, or he took the /clear back
      const LATER = AT + 2000, OLD = { mode: ASK, at: 0 }, theirs = (key, mode) => ({ modes: { [`claude:${key}`]: { mode, at: LATER } } }), ide = { ide: true, pickedAt: { name: 0, ide: LATER, on: 0, pack: 0 } }, over = () => ({ over: true }), back = ({ messages }) => ({ messages: messages.filter((m) => m.composed.text !== '/clear') }), CASES = [
        [{ behind: BYPASS }, [BYPASS, AT + 1000, OLD]], [{ file: theirs('/clear', BYPASS) }, [ASK, 0, undefined]], [{ was: BYPASS, file: theirs('/clear', ASK) }, [ASK, LATER, undefined]], [{ was: EDITS, behind: BYPASS, file: theirs('/clear', ASK), left: [ASK, LATER] }, [ASK, LATER, { mode: EDITS, at: AT }]],
        [{ behind: EDITS, file: theirs('d5', BYPASS), left: [BYPASS, LATER] }, [EDITS, AT + 1000, OLD]], [{ behind: BYPASS, file: ide }, [BYPASS, AT + 1000, OLD]], [{ file: ide }, [ASK, 0, undefined]], [{ behind: BYPASS, wait: over }, [ASK, 0, undefined]], [{ clear: false, file: theirs('d9', BYPASS) }, [BYPASS, LATER, undefined]],
        [{ early: BYPASS }, [BYPASS, AT, OLD]],   // while the turn still ran that was then refused
        [{ file: theirs('d11', BYPASS) }, [BYPASS, LATER, undefined]], [{ was: EDITS, behind: BYPASS }, [BYPASS, AT + 1000, { mode: EDITS, at: AT }]], [{ behind: EDITS, file: theirs('/clear', BYPASS) }, [EDITS, AT + 1000, OLD]],
        [{ behind: EDITS, file: theirs('d14', BYPASS), wait: back, left: [BYPASS, LATER] }, [BYPASS, LATER, undefined]],
        // its process says that it is in the mode picked, and begins the /clear by itself then: it is let go of for that
        [{ early: BYPASS, itself: true }, [BYPASS, AT, OLD]],
        // its effort goes with its process, as new sessions start on a model that has none: the window saves its chats then
        [{ behind: BYPASS, effort: 'max' }, [BYPASS, AT + 1000, OLD]],
      ].map(([{ was, left = [was || ASK, was ? AT : 0], ...x }, is], i) => ({ resume: `d${i + 1}`, clear: true, was, left, ...x, is }));
      const a = await browser({ catalogs: { claude: { ...CLAUDE, defaultModel: model('new', 'Haiku 5.5', []) } } }), all = CASES.map(({ resume, was }) => { const s = chat(a, { profile: 'b', resume }); if (was) s.setMode(was); return s; }), waits = (id) => path.join(storage(a), '..', 'waits', `${id}.json`);
      for (const [i, s] of all.entries()) {
        const { clear, early, itself, effort } = CASES[i]; for (const text of ['go on', ...(clear ? ['/clear'] : [])]) { s.send(text); await flush(); } if (early) s.setMode(early); if (itself) s.agent.emit({ kind: 'mode', mode: early, changed: true });
        s.agent.emit({ kind: 'granted', updates: [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'Bash', ruleContent: 'make' }] }] });
        if (effort) { s.agent.emit({ kind: 'model', id: 'claude-opus-resolved' }); s.setEffort(effort); }
      }
      a.m.store.holds = all.map((s) => s.agent.ids[0]); a.perch.profileGroups.refused('c', limit, { model: '' });
      for (const [i, s] of all.entries()) { s.agent.refuse(limit, "You've hit your 5-hour limit"); await until(() => s.onward.state === 'waiting'); if (CASES[i].itself) { s.agent.cleared('c9'); same([s.agent, s.agentSessionId, s.onward.state], [null, CASES[i].resume, 'waiting']); } }
      await a.later(1000); CASES.forEach(({ behind }, i) => { if (behind) all[i].setMode(behind); }); const state = goes(a);
      CASES.forEach(({ file, wait }, i) => { const { id } = all[i]; if (file) put(a, id, { ...asFiled(has(all[i]), NEVER), modes: {}, ...file }); if (wait) { const kept = JSON.parse(fs.readFileSync(waits(id), 'utf8')); fs.writeFileSync(waits(id), JSON.stringify({ ...kept, ...wait(kept) })); } });
      const b = await browser({ state, at: AT + 5000 }), its = (t) => { const { mode, before } = t.pickedAt; return [t.ide, t.mode, mode, before]; };
      CASES.forEach(({ resume, wait, file, is }, i) => { const t = b.perch.get(all[i].id); same([resume, t.onward.state, ...its(t)], [resume, wait === over ? '' : 'waiting', file === ide, ...is]); t.takePicks(); same([resume, ...its(t)], [resume, file === ide, ...is]); });
      const written = (s) => fs.statSync(fileOf(a, s.id)).mtimeMs, files = all.map(written), pages = all.map((s) => a.perch.panels.get(s.id).panel), shown = () => pages.map(({ got }) => got.findLast((m) => m.type === 'tabs').tabs[0].mode); for (const page of pages) page.fire({ type: 'ready' }); pages.at(-1).fire({ type: 'frame', focused: 1 }); same(shown(), CASES.map(({ was, early, behind }) => behind || early || was || ASK));
      all.forEach((s, i) => { const { resume, left, effort = '' } = CASES[i], had = s.effort; s.yields('works (browser)'); same([resume, shown()[i]], [resume, left[0]], 'its page says so'); same([resume, s.onward.state, ...its(s), had, s.effort], [resume, '', false, ...left, undefined, effort, '']); });
      // and it stays so as that one ends, with the next conversation in it, whose mode is filed by then
      a.perch.persist(); same(all.map(written), files, 'the file is the other’s'); all.forEach((s, i) => { put(a, s.id, { ...filed(a, s.id), modes: { ...modesOf(a, s), 'claude:c9': { mode: BYPASS, at: AT + 3000 } } }); s.takePicks(); same([s.agentSessionId, s.mode, s.pickedAt.mode], [CASES[i].resume, ...CASES[i].left]); });
      b.perch.dispose(); await a.later(7200e3); for (const [i, s] of all.entries()) { s.send('one'); await until(() => s.agent); same([CASES[i].resume, s.agent.o.permissionMode, s.agent.o.grants], [CASES[i].resume, CASES[i].left[0], undefined]); } a.perch.dispose();
    } finally { for (const k of ['hold', 'results']) delete knobs[k]; process.env.HOME = HOME; }
  });

  // the chat was on the other agent as the browser went, and he goes back to the first one in the later window
  await check('as he goes back to the other agent', async () => {
    for (const [was, steps, is] of [[BYPASS, [ASK], ASK], [ASK, [BYPASS], BYPASS], [ASK, ['/clear', BYPASS], ASK], [BYPASS, ['/clear', ASK], ASK], [BYPASS, [], BYPASS]]) {
      const a = await browser(), s = chat(a), goesTo = (x, kind) => same([x.switchVendor(kind, {}), x.kind], [true, kind]); s.setMode(was); goesTo(s, 'codex'); const state = goes(a); await a.later(1000);
      goesTo(s, 'claude'); for (const step of steps) { await a.later(1000); if (step === '/clear') clears(s, 'c9'); else s.setMode(step); } await a.later(1000); goesTo(s, 'codex');
      // an older version has kept no time with it: then what is filed is newer
      const older = structuredClone(state), [{ left }] = older['perch.sessions.v1'].sessions; delete left.claude.modeAt;
      for (const x of [state, older]) { const b = await browser({ state: x }), t = b.perch.get(s.id); same([t.kind, t.left.claude.mode], ['codex', was]); goesTo(t, 'claude'); same([steps, t.agentSessionId, t.mode], [steps, 'c1', is]); b.perch.dispose(); }
      a.perch.dispose();
    }
    // on a machine where he has Codex run without its sandbox, a chat that it is new to begins in Full access, but no
    // chat that Claude is new to in anything but the settings' own. That is no pick
    const box = await browser(), [c, d] = ['claude', 'codex'].map((kind) => chat(box, { kind })); await box.m.context.globalState.update('perch.codex.unsandboxed', { [os.hostname()]: true });
    same([[c, 'codex'], [d, 'claude']].map(([t, kind]) => { t.switchVendor(kind, {}); return [t.kind, t.mode, t.pickedAt.mode, filed(box, t.id).modes]; }), [['codex', FULL, 0, {}], ['claude', ASK, 0, {}]]); box.perch.dispose();
    // one that this version hasn't got is none, there and in the file
    const old = await browser(), x = chat(old); x.setMode(EDITS); x.switchVendor('codex', {}); x.left.claude.mode = 'yolo'; put(old, x.id, { ...filed(old, x.id), modes: { 'claude:c1': { mode: 'yolo', at: AT } } }); x.switchVendor('claude', {}); same([x.mode, x.pickedAt.mode], [ASK, 0]); old.perch.dispose();
    // what this window has picked itself since, with no file for it, is newer: at once, and after it has started again
    const a = await browser(), s = chat(a); s.setMode(BYPASS); s.yields('works (browser)'); await a.later(1000); s.setMode(ASK); s.switchVendor('codex', {}); const b = await browser({ state: goes(a) }), t = b.perch.get(s.id);
    same(filed(a, s.id).modes, { 'claude:c1': { mode: BYPASS, at: AT } }); for (const x of [s, t]) { x.switchVendor('claude', {}); same([x.kind, x.mode], ['claude', ASK]); } for (const x of [a, b]) x.perch.dispose();
  });
}

// ---- as the other window lets go of the chat, or ends

async function onceItLetsGo() {
  /** The window before, with a chat; the one opened in its place, which has met it; the page of the chat there. */
  async function two(x) {
    const a = await browser(), s = chat(a), b = await browser({ state: goes(a), ...x }), t = b.perch.get(s.id), panel = b.m.restorePanel(s.id, 'Release notes'); panel.fire({ type: 'ready' }); await flush(); await a.later(1000);
    const o = b.office(11, { how: 'browser', list: [row({ sid: s.id, conversations: ['claude:c1'] })] }), shown = () => { const [tab] = panel.got.findLast((m) => m.type === 'tabs').tabs; return [panel.title, tab.title, tab.mode, tab.profile.id, tab.model, tab.effort, tab.pack]; };
    return { a, s, b, t, o, shown, ends: () => { for (const w of [a, b]) w.perch.dispose(); } };
  }
  const ITS = ['Notes of 1.2', 'Notes of 1.2', 'plan', 'b', 'opus', 'xhigh', 'pstack'], WAS = ['Release notes', 'Release notes', 'default', 'a', '', '', 'trivialpowers'];
  for (const [name, gone] of [['it has the chat no more', ({ b, o }) => b.says(o, { t: 'chats', list: [] })], ['it has ended', ({ b, o }) => b.goes(o, { dead: true })]]) await check(name, async () => {
    const x = await two(), { a, s, b, t, shown } = x; await picksAll(a, s); same([shown(), t.pickedAt], [WAS, NEVER]); const { mtimeMs } = fs.statSync(fileOf(a, s.id)); gone(x);
    same([has(t), t.pickedAt, shown(), lines(t)], [has(s), s.pickedAt, ITS, []]); same(goes(b)['perch.sessions.v1'].sessions[0].pickedAt, s.pickedAt, 'saved with its window'); await b.later(1000); b.perch.persist(); same([t.pickedAt, fs.statSync(fileOf(b, s.id)).mtimeMs], [s.pickedAt, mtimeMs], 'and it was picked then');
    await flush(); t.send('two'); await flush(); same([t.ranOn, t.agent.o.permissionMode, t.agent.o.model, t.agent.o.effort, t.runPack], ['b', 'plan', 'opus', 'xhigh', 'pstack']); x.ends();
  });

  // a pack that he picked here while the chat waited is older than that one, and what its model doesn't take goes
  await check('what follows from it', async () => {
    const x = await two(), { a, s, b, t, o } = x; Object.assign(t, { packWhenIdle: 'superpowers', packMissing: 'trivialpowers', wayWanted: 'gateway' }); await a.later(1000); await picksAll(a, s); const file = filed(a, s.id); put(a, s.id, { ...file, model: 'old', effort: 'xhigh' }); const { mtimeMs } = fs.statSync(fileOf(a, s.id));
    await listed(b, 'b'); b.says(o, { t: 'chats', list: [] });
    same([t.pack, t.packWhenIdle, t.packMissing, t.wayWanted, t.model, t.effort, t.pickedAt, fs.statSync(fileOf(a, s.id)).mtimeMs], ['pstack', null, null, '', 'old', '', s.pickedAt, mtimeMs]); x.ends();
  });

  // he had the chat do another job there, after a /clear. A mode for that in which the agent may do less counts here too
  await check('its mode for another conversation', async () => {
    for (const [mine, theirs, taken] of [[BYPASS, 'plan', true], ['plan', BYPASS, false]]) {
      const x = await two(), { a, s, b, t, o } = x; t.setMode(mine); clears(s, 'c9'); s.setMode(theirs); same([t.mode, t.pickedAt.mode, s.pickedAt.mode], [mine, AT, AT + 1000]);
      b.says(o, { t: 'chats', list: [] }); same([mine, t.agentSessionId, t.mode, t.pickedAt.mode], [mine, 'c1', 'plan', taken ? AT + 1000 : AT]); x.ends();
    }
  });

  await check('an agent runs in it here', async () => {
    const x = await two(), { a, s, b, t, o } = x; t.send('one'); await flush(); s.setMode('plan'); b.says(o, { t: 'chats', list: [] }); same([t.mode, t.agent.modes], ['default', []]);
    // so it has that as it is opened next
    const c = await browser({ state: goes(b) }); same(c.perch.get(s.id).mode, 'plan'); c.perch.dispose(); x.ends();
  });

  // while the other window has a turn of the chat's, its name reaches the agent's record there, and the agent is told
  // of its pack. Neither is a pick: what he picked here meanwhile stays
  const NAMED = { name: 'Release notes', resume: undefined, title: undefined, named: undefined };
  for (const [name, x, begins, picks, of, was, goesOn, stays] of [
    ['its name reaches the record', NAMED, () => {}, (b, t) => b.perch.setTitle(t, 'Notes of 1.2'), ({ title, unsaved }) => [title, unsaved], ['Release notes', true], ['Release notes', false], ['Notes of 1.2', false]],
    ['its agent is told of its pack', {}, (s) => s.setPack('pstack'), (b, t) => t.setPack('superpowers'), ({ pack, packTold }) => [pack, packTold], ['pstack', 'trivialpowers'], ['pstack', 'pstack'], ['superpowers', 'trivialpowers']],
  ]) await check(name, async () => {
    const a = await browser(), s = chat(a, x); begins(s); s.send('hold on'); await flush(); const b = await browser({ state: goes(a), at: AT + 1000 }), t = b.perch.get(s.id), o = b.office(11, { how: 'browser', list: [row({ sid: s.id, conversations: [`claude:${s.agentSessionId}`] })] });
    same([of(s), of(t)], [was, was]); await picks(b, t); await a.later(2000); knobs.results = true; try { s.agent.finish(); await flush(); } finally { delete knobs.results; }
    same(of(s), goesOn); b.says(o, { t: 'chats', list: [] }); same(of(t), stays); for (const w of [a, b]) w.perch.dispose();
  });

  await check('nothing newer', async () => {
    const x = await two(), { s, b, t, o } = x; let tabs = 0, saves = 0; const { sendTabs, persist } = b.perch; b.perch.sendTabs = (...y) => { tabs++; return sendTabs.apply(b.perch, y); }; b.perch.persist = () => { saves++; return persist.call(b.perch); };
    const letsGo = () => { for (const list of [[row({ sid: s.id, conversations: ['claude:c1'] })], []]) b.says(o, { t: 'chats', list }); return [tabs, saves, has(t)]; };
    same(letsGo(), [0, 0, has(s)]); s.setMode('plan'); for (const again of [false, true]) same([again, ...letsGo()], [again, 1, 1, has(s)]); x.ends();
  });
}

// ---- what doesn't fit

async function misfits() {
  /** The window before, with all picked in its chat; and what one opened in its place has where the file is `text`. */
  async function start() {
    const a = await browser(), s = chat(a), state = goes(a), was = has(s); await a.later(1000); await picksAll(a, s);
    return { a, s, was, file: filed(a, s.id), later: async (text) => { put(a, s.id, text); const b = await browser({ state, at: AT + 5000 }); return { b, t: b.perch.get(s.id) }; } };
  }
  await check('no file of this version', async () => {
    const { a, s, was, file, later } = await start(), { pickedAt, ...rest } = file, whole = JSON.stringify(file);
    for (const [field, text] of [['', ''], ['', whole.slice(0, -9)], ['version', 'null'], ['version', '[]'], ['version', '7'], ['version', { ...file, version: 2 }], ['version', { ...file, version: undefined }], ['kind', { ...file, kind: 'gemini' }], ['kind', { ...file, kind: 'toString' }], ['kind', { ...file, kind: null }], ['resume', { ...file, resume: 7 }], ['resume', { ...file, resume: undefined }], ['resume', { ...file, resume: '' }],
      ['pickedAt', rest], ['pickedAt', { ...file, pickedAt: null }], ['pickedAt', { ...file, pickedAt: { ...pickedAt, on: 'now' } }], ['pickedAt', { ...file, pickedAt: { ...pickedAt, on: -1 } }], ['pickedAt', { ...file, pickedAt: { on: pickedAt.on } }]]) {
      // the window starts with the chat as it was saved, and that is said once, with none of its words
      const { b, t } = await later(text), why = field ? `its ${field} doesn't fit` : "the file isn't whole"; same([text, has(t), t.pickedAt, said(b)], [text, was, NEVER, [`tab ${s.id.slice(0, 8)}: what was picked for it elsewhere is left: ${why}`]]);
      // what he picks here is filed in its place
      t.setMode('acceptEdits'); t.setModel('old'); same([filed(b, s.id), said(b).length], [asFiled(has(t), { ...NEVER, mode: AT + 5000, on: AT + 5000 }), 1]); b.perch.dispose();
    }
    a.perch.dispose();
  });

  await check('one of its fields', async () => {
    const { a, s, was, file, later } = await start(), PARTS = { mode: ['modes'], name: ['title', 'titled', 'unsaved', 'named'], ide: ['ide'], on: ['profile', 'wayWanted', 'alone', 'chosenOn', 'perBackend', 'model', 'effort', 'fast'], pack: ['pack', 'packTold', 'packWhenIdle', 'packMissing'] };
    const PLAN = { mode: 'plan', at: AT + 1000 }; same(file.modes, { 'claude:c1': PLAN });
    const MODES = [null, 'plan', { mode: 'plan' }, { at: AT + 1000 }, { ...PLAN, at: 'now' }, { ...PLAN, at: -1 }, { ...PLAN, mode: ['plan'] }, { ...PLAN, mode: 'yolo' }, { ...PLAN, mode: 'read-only' }].map((x) => ({ 'claude:c1': x }));
    const ODD = { modes: [null, 'plan', 7, ...MODES], perBackend: [null, 'a', { a: null }, { a: 'opus' }, { a: { model: 'opus' } }, { a: { effort: 'low' } }, { a: { model: 'opus', effort: 'low' }, b: 7 }], title: ['', 7], pack: ['mine', null], packTold: ['mine', 7], packWhenIdle: ['pstack'], packMissing: ['pstack'] };
    for (const [part, fields] of Object.entries(PARTS)) for (const field of fields) for (const value of [undefined, ...(ODD[field] || [typeof file[field] === 'string' ? 7 : 'yes', null])]) {
      const { b, t } = await later({ ...file, [field]: value }), left = part === 'mode' ? { mode: was.mode } : Object.fromEntries(fields.map((k) => [k, was[k]]));
      same([field, value, has(t), t.pickedAt, said(b)], [field, value, { ...has(s), ...left }, { ...s.pickedAt, [part]: 0 }, [`tab ${s.id.slice(0, 8)}: what was picked for it elsewhere is left: its ${field} doesn't fit`]]); b.perch.dispose();
    }
    // of its modes only those that don't fit are left, wherever they stand
    for (const odd of [...['gemini:c1', 'toString:c1', 'c1', '', ':claude'].map((key) => [key, PLAN]), ['claude:c9', 7]]) for (const modes of [[odd, ['claude:c1', PLAN]], [['claude:c1', PLAN], odd]]) {
      const { b, t } = await later({ ...file, modes: Object.fromEntries(modes) }); same([modes, has(t), t.pickedAt, said(b)], [modes, has(s), s.pickedAt, [`tab ${s.id.slice(0, 8)}: what was picked for it elsewhere is left: its modes doesn't fit`]]); b.perch.dispose();
    }
    a.perch.dispose();
  });

  // of the stretches that its state has, which say what a conversation is a copy of
  await check('its periods', async () => {
    const a = await browser(), s = chat(a), state = goes(a), its = { kind: 'claude', resume: 'c1', said: true }; await a.later(1000); s.setMode(BYPASS);
    for (const periods of [undefined, 7, [null, its], ...[7, [], [7], ['']].map((copyOf) => [{ ...its, copyOf }]), [{ ...its, resume: 'k1', copyOf: ['c1'] }, { ...its, copyOf: ['k1'] }]]) {
      const odd = structuredClone(state); odd['perch.sessions.v1'].sessions[0].periods = periods; const b = await browser({ state: odd }); same([periods, b.perch.get(s.id).mode], [periods, BYPASS]); b.perch.dispose();
    }
    a.perch.dispose();
  });

  // nothing of it holds a window's start up, or what it saves: his picks hold there all the same
  const saidOnly = (a) => said(a).map((l) => l.replace(/^tab \S+ /, ''));
  await check('the disk is full', async () => {
    const a = await browser(), [s, t] = [chat(a), chat(a, { resume: 'c2' })], { renameSync } = fs, FULL = 'ENOSPC: no space left on device';
    fs.renameSync = (from, to) => { if (path.dirname(String(to)) === storage(a)) throw new Error(FULL); return renameSync(from, to); };
    try { for (const x of [s, t]) { x.setMode('plan'); x.setIde(true); } } finally { fs.renameSync = renameSync; }
    same([saidOnly(a), goes(a)['perch.sessions.v1'].sessions.map((x) => [x.mode, x.ide, x.pickedAt.mode])], [[s, t].map(() => `what is picked for it can't be kept for another window: ${FULL}`), [s, t].map(() => ['plan', true, AT])]); same([s, t].map((x) => filed(a, x.id)), [null, null]);
    s.setMode('default'); t.setPack('pstack'); same([[s, 'c1'], [t, 'c2']].map(([x, c]) => { const { modes, ide } = filed(a, x.id); return [modes[`claude:${c}`], ide]; }), ['default', 'plan'].map((mode) => [{ mode, at: AT }, true]), 'the next pick is filed again, with those'); a.perch.dispose();
  });
  await check('the folder is no folder', async () => {
    const a = await browser(), s = chat(a); s.setMode('plan'); fs.rmSync(storage(a), { recursive: true }); fs.writeFileSync(storage(a), 'x');
    try {
      const b = await browser({ state: goes(a) }), t = b.perch.get(s.id); t.setModel('opus'); same([t.mode, t.model, saidOnly(b)], ['plan', 'opus', ['what was picked for it elsewhere is left: ENOTDIR']]); b.perch.closeSession(s.id); same(b.perch.sessions, []); b.perch.dispose();
    } finally { fs.rmSync(storage(a)); }
    a.perch.dispose();
  });
  await check('a file that stays', async () => {
    const a = await browser(), s = chat(a), file = fileOf(a, s.id); s.setMode('plan'); fs.rmSync(file); fs.mkdirSync(path.join(file, 'x'), { recursive: true }); a.perch.closeSession(s.id);
    same([a.perch.sessions, saidOnly(a).length, saidOnly(a)[0].startsWith("the file of what was picked for it can't be removed: ")], [[], 1, true]); fs.rmSync(file, { recursive: true }); a.perch.dispose();
  });
}

// ---- its editor tab, which VS Code has kept by the name that the chat had

async function itsTab() {
  await check('a tab that waits to be shown', async () => {
    const a = await browser(), [s, t] = [chat(a), chat(a, { resume: 'c2', title: 'Login page' })], state = goes(a); await a.later(1000); await a.perch.setTitle(s, 'Notes of 1.2');
    const tabs = (w) => [w.ui.waiting.map((x) => x.label), w.ui.panels.filter((p) => !p.disposed).map((p) => p.title), w.ui.closedTabs];
    // once VS Code has had its time to bring the tabs back, the chat has one tab, by its name now. The other's is left
    const b = await browser({ state }); for (const label of ['Release notes', 'Login page']) b.m.waitingTab(label); b.restored(); await flush(); same(tabs(b), [['Login page'], ['Notes of 1.2'], ['Release notes']]); b.perch.dispose();
    // so it is where he goes to the chat from a list before that, or gets the name later, as the other window ends
    const c = await browser({ state }); for (const label of ['Login page', 'Release notes']) c.m.waitingTab(label); c.perch.focusTab(c.perch.get(s.id)); await flush(); c.restored(); await flush(); same(tabs(c), [['Login page'], ['Notes of 1.2'], ['Release notes']]); c.perch.dispose();
    fs.rmSync(fileOf(a, s.id)); const d = await browser({ state }), o = d.office(11, { how: 'browser', list: [row({ sid: s.id, conversations: ['claude:c1'] })] }); for (const label of ['Release notes', 'Login page']) d.m.waitingTab(label);
    await a.later(1000); await a.perch.setTitle(s, 'Of the parsers'); d.goes(o, { dead: true }); d.restored(); await flush(); same([d.perch.get(s.id).title, tabs(d)], ['Of the parsers', [['Login page'], ['Of the parsers'], ['Release notes']]]); same(d.perch.sessions.length, 2); for (const x of [a, d]) x.perch.dispose();
  });
}

(async () => {
  await whatIsFiled();
  await whatComesBack();
  await itsMode();
  await onceItLetsGo();
  await misfits();
  await itsTab();

  console.log('CHAT PICKS OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
