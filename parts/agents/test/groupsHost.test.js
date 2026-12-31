'use strict';
// What a window knows of its groups of profiles (note 232): which there are, which accounts are out and until when,
// which one a tab's next message goes to, and the actions that make and change a group. No model calls: the agents are
// fakes.
// a run that stops before it prints 'GROUPS HOST OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required (each machine of
// groupWindow.js another), and no folder of a developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-groups-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const { getConnectClaudeHtml } = require('../src/connectClaude');
const { install, flush, knobs } = require('./stubs');
const { open, at, until, NAMES } = require('./groupWindow');
const P = require('../src/profiles');
const Share = require('../src/usageShare');
const WaitStore = require('../src/waitStore');
const { SHARE } = require('../src/limitRefusal');

const BOTH = { a: 'personal', b: 'personal' }, FOUR = at(24, 16, 0), five = { of: 'limit', limit: 'five_hour', model: '', ends: FOUR, code: '' };
const ALL = { ...BOTH, c: 'personal' }, MONDAY = at(28, 21, 0), week = { ...five, limit: 'seven_day', ends: MONDAY };
const noModel = { of: 'model', limit: '', model: '', ends: 0, code: 'model_not_found' };
const MIN = 60000, WORDS = "You've hit your 5-hour limit · resets 4pm";
const { a: FIRST, b: SECOND } = NAMES, SIGN_IN = [{ id: 'profileSignIn:a', label: 'Sign In' }], NO_ROOM = 'no account of the group personal has room now';
/** A refusal for a reason of the account's own. */
const refusedFor = (code) => ({ of: 'account', limit: '', model: '', ends: 0, code });
/** From now on a process let go is there until the function given back is called. */
const hold = () => { let ends; knobs.keepDone = new Promise((r) => { ends = r; }); return () => { delete knobs.keepDone; ends(); }; };
/** Tab `t` switched to the other vendor from its page, to `profile`, or with none named. */
const switchTo = async (g, t, kind, profile) => { g.v.fire({ type: 'switchVendor', sid: t.id, kind, model: null, profile }); await until(() => t.kind === kind); };
/** Claude Code's event on a limit, as claudeAgent.js gives it. */
const event = (more) => ({ kind: 'limit', status: 'rejected', limit: 'five_hour', ends: FOUR, credits: false, code: '', ...more });
/** Account `id`'s folder on the machine of window `g`. */
const folderOf = (g, id) => path.join(g.m.home, '.config', 'agentic-works', 'profiles', id, 'claude');
/** Account `id`'s marks that hold, each as why it is out, and the limit, or the model it hasn't got. */
const marks = (g, id) => g.host.marksOf(id).map((m) => `${m.why} ${m.limit || m.model}`).sort();
/** The marks as the machine has them, those that were ended too. */
const onDisk = (g) => fs.readdirSync(g.limitsDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(g.limitsDir, f), 'utf8')));
/** How many lines of the window's output match. */
const traced = (g, re) => g.m.ui.traces.filter((l) => re.test(l)).length;
/** The profiles list changed, each profile by `fn`. */
const relist = (g, fn) => g.m.perch.updateProfiles((l) => ({ ...l, profiles: l.profiles.map(fn) }), 'a test');
/** `during` run with fs[name] failing for what is in the marks' folder, the first `times` times. */
function failing(g, name, during, times = Infinity) {
  const real = fs[name];
  fs[name] = (...args) => {
    if (args.some((x) => String(x).startsWith(g.limitsDir)) && times-- > 0) throw new Error('EACCES: permission denied.');
    return real(...args);
  };
  try { during(); } finally { fs[name] = real; }
}
/** Another window's reading of account `id`'s session, as the file every window shares has it. Back once `g` has it. */
async function another(g, id, percent, askedAt, fetchedAt) {
  const folder = folderOf(g, id), limits = [{ kind: 'session', percent, resetsAt: new Date(FOUR).toISOString(), model: null }];
  Share.write(Share.fileFor(Share.usageDir({}, g.m.home), folder), { folder, limits, error: null, askedAt, fetchedAt, answeredAt: fetchedAt, backoffMs: 0, backoffUntil: 8.64e15 });
  await until(() => g.m.perch.meter.usageOf(folder).fetchedAt === fetchedAt);
}
// what Claude Code writes in account `id`'s folder at a sign-in, the login and a moment later whose it is, as if at
// `time`, by the window's clock
const wrote = (g, id, name, what, time) => { const file = path.join(folderOf(g, id), name); fs.writeFileSync(file, JSON.stringify(what)); fs.utimesSync(file, time / 1000, time / 1000); };
const wroteLogin = (g, id, who, time = g.now()) => wrote(g, id, '.credentials.json', { claudeAiOauth: { accessToken: `made-up-${who}` } }, time);
const wroteAccount = (g, id, who, time = g.now()) => wrote(g, id, '.claude.json', { oauthAccount: { emailAddress: `${who}@example.com`, accountUuid: `account-${who}`, organizationUuid: `org-${who}` } }, time);
/**
 * Account a's Sign In pressed: a login lands at `time`, `meanwhile` happens, and only then it is known to be `who`'s.
 * Back once that has been judged.
 */
async function signIn(g, who, { time = g.now(), meanwhile = () => {} } = {}) {
  const { perch } = g.m;
  g.m.changeConfig({ 'claude.executable': '/opt/claude' }); perch.meter.loginPollMs = 5;
  let judged = false; perch.profileSignIn('a').then(() => { judged = true; }); await until(() => perch.meter.signIn);
  fs.rmSync(path.join(folderOf(g, 'a'), '.claude.json'), { force: true });   // the press wrote it anew, by the computer's clock
  wroteLogin(g, 'a', who, time); await until(() => perch.landingFolders && perch.landingFolders.size); await meanwhile();
  wroteAccount(g, 'a', who, time); await until(() => judged);   // its own timers don't keep the run going
}

(async () => {
  const one = await open({ labels: BOTH }), two = await open({ beside: one });
  assert.deepStrictEqual(one.host.groups(), [{ key: 'personal', name: 'personal', due: [], ids: ['a', 'b'], list: ['a', 'b'], resets: { a: 0, b: 0 } }]);
  const t = one.tab(), u = two.tab(), next = (g, x) => { const c = g.host.choose(x); return [c.how, c.to]; };
  assert.deepStrictEqual([t.profile, !!one.host.follows(t), next(one, t)], ['a', true, ['room', 'a']]);
  t.alone = true; assert.strictEqual(one.host.follows(t), null); t.alone = false;

  // a mark is the machine's: every window sees it, and it ends by the clock
  one.host.refused('a', five, { model: '' }); await until(() => two.host.marksOf('a').length);
  assert.deepStrictEqual([next(one, t), next(two, u)], [['room', 'b'], ['room', 'b']]);
  one.at(16, 0); two.at(16, 0); assert.deepStrictEqual(next(two, u), ['room', 'b']); one.at(16, 1); two.at(16, 1); assert.deepStrictEqual([next(one, t), next(two, u)], [['room', 'a'], ['room', 'a']]);
  // … or by a reading, an answer, or a new sign-in; readings are asked for every account of a group a tab here follows
  for (const end of [(g) => g.read('a', { session: 0 }), (g) => g.host.answered('a', { model: 'claude-opus-5-6', sentAt: g.now() + 1 }), (g) => g.signIn('a')]) { const g = await open({ labels: BOTH }), x = g.tab(); g.mark('a', 'five_hour', FOUR); assert.deepStrictEqual(next(g, x), ['room', 'b']); await end(g); assert.deepStrictEqual(next(g, x), ['room', 'a']); }
  assert.deepStrictEqual(one.m.perch.signInFolders().length, 2);
  assert.deepStrictEqual((one.signOut('a'), next(one, t)), ['room', 'b']);

  // what an agent says marks the account it runs on, grouped or not: a refusal, a limit's event, credits that paid
  knobs.results = true; const g = await open({ labels: {} }), x = g.tab(); await g.say(x, 'hold one');
  g.agent(x).emit({ kind: 'limit', status: 'rejected', limit: 'five_hour', ends: FOUR, credits: true, code: '' });
  assert.deepStrictEqual(g.host.marksOf('a').map((m) => m.why), ['credits']);
  g.agent(x).finish(); assert.deepStrictEqual(g.host.marksOf('a').map((m) => m.why), ['credits'], 'an answer credits paid for ends no mark');
  g.agent(x).emit({ kind: 'limit', status: 'rejected', limit: '', ends: 0, credits: false, code: '' }); assert.strictEqual(g.host.marksOf('a').length, 1, 'no name, no mark');

  // a labels file that can't be read, or of a later version: no group, nothing written over
  for (const text of ['{', '{"version":2}']) { const w = await open({ labels: BOTH }), y = w.tab(); y.alone = true; fs.writeFileSync(w.labelsFile, text); await until(() => !w.host.groups().length);
    assert.deepStrictEqual([y.profile, y.alone, !!w.host.setLabel('c', 'personal'), fs.readFileSync(w.labelsFile, 'utf8')], ['a', true, true, text]); }
  // marks that can't be written are kept in the window that made them
  const ro = await open({ labels: BOTH }), z = ro.tab(); ro.noLimits(); ro.host.refused('a', five, { model: '' });
  assert.deepStrictEqual(next(ro, z), ['room', 'b']);

  // the actions
  const act = await open({ labels: { c: 'work' } }), list = () => act.m.perch.orderedProfiles().map((p) => p.id);
  assert.strictEqual(act.host.make({ name: ' My  own ', ids: ['c', 'a'] }), null);
  assert.deepStrictEqual([act.host.groups().map((x) => [x.name, x.ids]), list()], [[['My own', ['c', 'a']]], ['c', 'a', 'b', 'p-chatgpt']]);
  assert.deepStrictEqual([act.host.make({ name: 'my OWN', ids: ['b', 'a'] }).reason, act.host.make({ name: '', ids: ['a', 'b'] }).reason, act.host.make({ name: 'x', ids: ['a'] }).reason], ['Another group is named my OWN.', 'Give the group a name.', 'Tick two accounts or more.']);
  assert.deepStrictEqual([act.host.setLabel('b', 'My own'), act.host.move('my own', 'p-chatgpt'), act.host.due('a', true), act.host.rename('my own', 'Home')], [null, null, null, null]);
  assert.deepStrictEqual([act.host.groups().map((x) => [x.key, x.due, x.ids]), list()], [[['home', ['a'], ['c', 'a', 'b']]], ['c', 'a', 'b', 'p-chatgpt']]);
  assert.deepStrictEqual([act.host.forget('b'), act.host.groups()[0].ids.length, act.host.remove('home'), act.host.groups()], [null, 2, null, []]);

  // ---- which group a tab follows: asked by its kind, account, `alone` and model, as for a tab that is yet to come
  const tab = { kind: 'claude', profile: 'a', alone: false, model: '' };
  {
    const g = await open({ labels: { ...BOTH, c: 'work', 'p-chatgpt': 'personal' } });
    const follows = (more) => (g.host.follows({ ...tab, ...more }) || {}).key;
    assert.deepStrictEqual([{}, { profile: 'b' }, { alone: true }, { kind: 'codex' }, { profile: 'c' }, { profile: '' }].map(follows), ['personal', 'personal', undefined, undefined, undefined, undefined]);
    assert.deepStrictEqual(['a', 'c', 'p-chatgpt', 'gone'].map((id) => (g.host.groupOf(id) || {}).key), ['personal', undefined, undefined, undefined]);
    assert.deepStrictEqual([g.host.choose({ ...tab, profile: 'c' }), g.host.choose({ ...tab, profile: 'b' }).to], [null, 'a'], 'the first of the group, whichever the tab is on');
  }

  // ---- the model a tab runs on an account: its process's own word, on the one that runs on; else what that account's
  // own list makes of the tab's pick
  {
    const g = await open({ labels: BOTH }), base = g.m.cats.claude;
    // on b the default is another model, as it goes by the plan, and so is what `opus` stands for
    const onB = { ...base, defaultModel: { ...base.defaultModel, model: 'claude-fable-5-2' }, models: base.models.map((m) => (m.value === 'opus' ? { ...m, resolved: 'claude-opus-4-8' } : m)) };
    g.m.cats.claude = ({ env }) => (env.CLAUDE_CONFIG_DIR === folderOf(g, 'b') ? onB : base);
    const on = (id, model, o) => g.host.modelOn({ ...tab, model }, id, o), had = g.m.loads.claude;
    assert.deepStrictEqual([on('b', '', { peek: true }), on('b', 'opus', { peek: true }), g.m.loads.claude - had], ['claude-opus-resolved', 'claude-opus-resolved', 0], "a look asks Claude Code for no list: it goes by the window's until b's own is here");
    on('b', ''); await until(() => on('b', '') === 'claude-fable-5-2');
    assert.deepStrictEqual([on('b', ''), on('b', 'opus'), on('b', '', { peek: true }), on('a', 'opus')], ['claude-fable-5-2', 'claude-opus-4-8', 'claude-fable-5-2', 'claude-opus-resolved']);
    assert.deepStrictEqual([on('b', 'claude-mythos-5'), on('gone', 'opus')], ['claude-mythos-5', ''], 'one the list lacks is itself');
    const t = g.tab(), here = () => ['a', 'b'].map((id) => g.host.modelOn(t, id));
    await g.say(t, 'one'); g.agent(t).emit({ kind: 'model', id: 'claude-opus-5-6' });
    assert.deepStrictEqual(here(), ['claude-opus-5-6', 'claude-fable-5-2']);
    t.setModel('opus'); assert.deepStrictEqual(here(), ['claude-opus-resolved', 'claude-opus-4-8']);
    // no list at all: the default isn't known
    g.m.perch.profileCatalogs.clear(); g.m.perch.catalog.claude = null; g.m.cats.claude = null;
    assert.deepStrictEqual([on('b', ''), on('b', '', { peek: true }), on('b', 'opus')], ['', '', 'opus']);
  }

  // ---- a group's accounts as a tab finds them, and the one its next message goes to
  {
    const g = await open({ labels: ALL }), t = g.tab(), list = g.m.cats.claude, listed = [];
    g.m.cats.claude = ({ env }) => { listed.push(env.CLAUDE_CONFIG_DIR); return list; };
    g.mark('a', 'five_hour', FOUR); g.signOut('c');
    const [mark] = g.host.marksOf('a'), model = 'claude-opus-resolved';
    assert.deepStrictEqual([mark.limit, mark.ends, mark.until], ['five_hour', FOUR, FOUR + MIN]);
    const accounts = [
      { id: 'a', name: NAMES.a, ready: true, marks: [mark], model, state: { is: 'out', mark } },
      { id: 'b', name: NAMES.b, ready: true, marks: [], model, state: { is: 'room', mark: null } },
      { id: 'c', name: NAMES.c, ready: false, marks: [], model, state: { is: 'signedOut', mark: null } },
    ];
    for (const o of [undefined, { peek: true }]) {
      assert.deepStrictEqual(g.host.accounts(t, g.host.follows(t), o), accounts);
      assert.deepStrictEqual(g.host.choose(t, o), { how: 'room', to: 'b', back: null, accounts });
    }
    assert.strictEqual(t.profile, 'a', 'the tab is where it was');
    await until(() => listed.includes(folderOf(g, 'b'))); assert.deepStrictEqual(['b', 'c'].map((id) => listed.includes(folderOf(g, id))), [true, false], "Claude Code isn't asked for the models of an account that is signed out");
    // the account given is set up for a process to start there: its folder shares what is in ~/.claude. Not for a look
    const shared = () => fs.existsSync(path.join(folderOf(g, 'b'), 'new.json'));
    fs.writeFileSync(path.join(g.m.home, '.claude', 'new.json'), '{}');
    g.host.choose(t, { peek: true }); assert.strictEqual(shared(), false);
    g.host.choose(t); assert.strictEqual(shared(), true);
    // every one out: the one with room first is waited for. Nobody signed in: the first, for its Sign In
    g.mark('b', 'seven_day', MONDAY);
    assert.deepStrictEqual([next(g, t), g.host.choose(t).back], [['wait', null], { id: 'a', at: FOUR + MIN, ends: FOUR }]);
    g.signOut('a'); g.signOut('b'); assert.deepStrictEqual(next(g, t), ['hold', 'a']);
  }
  // … nor is the one the tab's process runs on set up at each message: any other is, and that one for its next process
  {
    const g = await open({ labels: ALL }), t = g.tab(), server = (name) => fs.writeFileSync(path.join(g.m.home, '.claude.json'), JSON.stringify({ mcpServers: { [name]: { command: name } } }));
    const servers = () => Object.keys(JSON.parse(fs.readFileSync(path.join(folderOf(g, 'a'), '.claude.json'), 'utf8')).mcpServers);
    server('docs'); await g.say(t, 'one'); server('tickets'); await g.say(t, 'two'); assert.deepStrictEqual(servers(), ['docs'], 'Claude Code writes the account file there itself');
    g.m.perch.removing = new Map([['b', 'going']]); g.mark('a', 'five_hour', FOUR); assert.strictEqual(g.host.choose(t).to, 'c');
    g.at(16, 1); g.agent(t).ended = true; g.host.choose(t); assert.deepStrictEqual(servers(), ['tickets']);
  }
  // one that can't be set up is passed over as not signed in, and the output says why; so is one that is being removed
  {
    const g = await open({ labels: ALL }), t = g.tab();
    fs.cpSync(folderOf(g, 'a'), path.join(g.m.home, 'elsewhere', 'claude'), { recursive: true });
    relist(g, (p) => (p.id === 'a' ? { ...p, folder: '~/elsewhere/claude' } : p)); g.m.perch.removing = new Map([['b', 'going']]);
    assert.strictEqual(g.host.choose(t, { peek: true }).to, 'a', 'a look sets nothing up');
    const { how, to, accounts } = g.host.choose(t);
    assert.deepStrictEqual([how, to, accounts.map((x) => [x.ready, x.state.is])], ['room', 'c', [[false, 'signedOut'], [false, 'signedOut'], [true, 'room']]]);
    assert.strictEqual(traced(g, /profile a: its folder ~\/elsewhere\/claude could not be set up/), 1);
  }
  // a login gone unseen: a look goes by what was read in the last seconds; a message to go reads it, for later looks
  {
    const g = await open({ labels: BOTH }), t = g.tab(), look = () => g.host.choose(t, { peek: true }).to;
    look(); g.m.perch.profileWarns.get('a').at = Infinity;   // in those seconds still, however slow the computer is
    fs.rmSync(path.join(folderOf(g, 'a'), '.credentials.json'));
    assert.deepStrictEqual([look(), g.host.choose(t).to, look()], ['a', 'b', 'b']);
  }
  // what a tab knows of an account by itself counts there alone; where both end together, the account's own is named
  {
    const g = await open({ labels: BOTH }), t = g.tab(), u = g.tab();
    t.onward = { saved: () => null, queued: () => 0, view: () => null, own: new Map([['a', [{ limit: '', says: '', model: '', why: 'refused', at: g.now(), ends: 0, until: FOUR + MIN, code: '', over: 0, by: '', eased: false }]]]) };
    assert.deepStrictEqual([next(g, t), next(g, u)], [['room', 'b'], ['room', 'a']]);
    g.mark('a', 'five_hour', FOUR);
    const [a] = g.host.choose(t).accounts; assert.deepStrictEqual([a.marks.length, a.state.mark.limit], [2, 'five_hour']);
  }

  // ---- Due date on for neighbours: by each account's reset as last read. One not read comes last
  {
    const g = await open({ labels: ALL, due: ['a', 'b', 'c'] }), t = g.tab(), order = () => g.host.groups()[0].ids.join('');
    assert.deepStrictEqual([g.host.groups()[0].due, order()], [['a', 'b', 'c'], 'abc'], 'none read: as the list has them');
    g.read('c', { session: 5, weekly_all: 40 }, { weekly_all: MONDAY }); g.read('b', { session: 5, weekly_all: 60 }, { weekly_all: at(25, 9, 0) });
    assert.deepStrictEqual([order(), g.host.follows(t).ids.join(''), g.host.choose(t).to], ['bca', 'bca', 'b']);
    assert.deepStrictEqual([g.host.groups()[0].list, g.host.groups()[0].resets], [['a', 'b', 'c'], { a: 0, b: at(25, 9, 0), c: MONDAY }], "the list's order, and each reset, beside them");
    assert.deepStrictEqual([g.host.sooner('b', 'c'), g.host.sooner('c', 'b'), g.host.sooner('b', 'a'), g.host.sooner('b', 'p-chatgpt')], [true, false, true, false]);
    g.at(9, 0, 25); assert.strictEqual(order(), 'cba', "b's next is a week on");
    assert.deepStrictEqual([g.host.sooner('b', 'c'), g.host.sooner('c', 'b')], [false, true]);
    // one between them that is off parts them: its place is the list's, and so is theirs
    assert.deepStrictEqual([g.host.due('b', false), order(), g.host.sooner('c', 'a')], [null, 'abc', false]);
    assert.deepStrictEqual([g.host.due('b', true), g.host.due('a', false), order()], [null, null, 'acb'], 'and one above them comes first');
  }

  // ---- a reading marks an account and ends its marks, whoever asked for it, and in a group or not
  {
    const g = await open({ labels: {} }), T = g.now(), { meter } = g.m.perch;
    await another(g, 'c', 100, T, T + 1); assert.deepStrictEqual(marks(g, 'c'), ['used five_hour']);
    g.mark('a', 'five_hour', FOUR);
    await another(g, 'a', 0, T - 1000, T + 1000); assert.deepStrictEqual(marks(g, 'a'), ['refused five_hour'], 'asked before the account refused');
    await another(g, 'a', 0, T + 2000, T + 2001); assert.deepStrictEqual(marks(g, 'a'), []);
    // once: refused again, the account is out to the end, whatever a reading says
    g.at(15, 55); g.mark('a', 'five_hour', FOUR); g.read('a', { session: 0 }); assert.deepStrictEqual(marks(g, 'a'), ['refused five_hour']);
    // a reading is looked at once: told again, as at every poll, it is no news of an account that was signed in since
    g.read('b', { session: 100 }); assert.deepStrictEqual(marks(g, 'b'), ['used five_hour']);
    g.signIn('b'); meter.emit('poll'); assert.deepStrictEqual(marks(g, 'b'), []);
  }

  // ---- marks are the sign-in's: two profiles on one folder share them, and ~/.claude has its own
  {
    const g = await open({ labels: {} }), out = () => ['a', 'b', 'c'].map((id) => marks(g, id).length);
    relist(g, (p) => (p.id === 'b' ? { ...p, folder: '~/.config/agentic-works/profiles/a/claude' } : p.id === 'c' ? { ...p, folder: '~/.claude' } : p));
    g.mark('a', 'five_hour', FOUR); assert.deepStrictEqual(out(), [1, 1, 0]);
    g.mark('c', 'five_hour', FOUR); assert.deepStrictEqual(out(), [1, 1, 1]);
    g.signIn('b'); assert.deepStrictEqual(out(), [0, 0, 1]);
  }
  // none for a profile that no group can have: Codex's, a company's, or one that is gone
  {
    const g = await open({ labels: {} });
    g.m.perch.updateProfiles((l) => ({ ...l, profiles: [...l.profiles, { id: 'p-co', name: 'Acme', vendor: 'claude', way: 'signIn', folder: '~/.claude', company: true }] }), 'a test');
    assert.strictEqual(g.m.perch.profileOf('p-co').company, true);
    for (const id of ['p-chatgpt', 'p-co', 'gone', '']) { g.mark(id, 'five_hour', FOUR); assert.deepStrictEqual([g.host.marksOf(id), onDisk(g)], [[], []], id); g.host.signedIn(id); }
  }

  // ---- two windows in the same moment: each changes what the files have then, not what it read last
  {
    const one = await open({ labels: BOTH }), two = await open({ beside: one });
    one.host.refused('a', five); two.host.refused('a', week);
    assert.deepStrictEqual(marks(two, 'a'), ['refused five_hour', 'refused seven_day']);
    one.host.answered('a', { model: '', sentAt: one.now() + 1 });
    assert.deepStrictEqual([marks(one, 'a'), onDisk(one).map((m) => m.by)], [[], ['answer', 'answer']]);
    two.host.refused('a', { ...week, limit: 'seven_day_opus', model: 'opus' });
    assert.deepStrictEqual(marks(two, 'a'), ['refused seven_day_opus'], 'what was ended there stays ended');
  }
  // … nor does one put back what it isn't changing: as it writes that one limit has ended, the other window finds the
  // account at the other again. Each way round, as the files are read in one order
  for (const [ends, comes] of [[five, week], [week, five]]) {
    const one = await open({ labels: {} }), two = await open({ beside: one }), { renameSync } = fs;
    one.host.refused('a', comes); one.host.answered('a', { model: '', sentAt: one.now() + 1 });
    one.at(15, 55); two.at(15, 55); one.host.refused('a', ends);
    fs.renameSync = (...args) => { fs.renameSync = renameSync; one.host.refused('a', comes); return renameSync(...args); };
    try { two.host.answered('a', { model: '', sentAt: two.now() + 1 }); } finally { fs.renameSync = renameSync; }
    assert.deepStrictEqual(marks(two, 'a'), [`refused ${comes.limit}`]);
  }
  // a mark's file goes with its time
  {
    const g = await open({ labels: {} });
    g.mark('a', 'five_hour', FOUR); g.mark('a', 'seven_day', MONDAY); g.mark('b', 'five_hour', FOUR);
    g.at(16, 0); assert.strictEqual(onDisk(g).length, 3);
    g.at(16, 1); assert.deepStrictEqual(onDisk(g).map((m) => m.limit), ['seven_day']);
  }

  // ---- marks that can't be written: this window goes by them, all of them, until they end as any other, and says so
  for (const end of [(g) => g.at(16, 1), (g) => g.read('a', { session: 0, weekly_all: 100 }, { weekly_all: MONDAY }), (g) => g.signIn('a'), (g) => g.host.answered('a', { model: '', sentAt: g.now() + 1 })]) {
    const g = await open({ labels: {} }), t = g.tab(); let looks = 0;
    g.noLimits(); g.mark('a', 'five_hour', FOUR);
    assert.strictEqual(traced(g, /profile groups: a: whether it is out could not be written, so only this window knows it: .*[^.]$/), 1);
    g.mark('a', 'seven_day', MONDAY); assert.deepStrictEqual(marks(g, 'a'), ['refused five_hour', 'refused seven_day']);
    t.onward = { saved: () => null, queued: () => 0, view: () => null, look() { looks++; } }; end(g);
    assert.deepStrictEqual([marks(g, 'a').includes('refused five_hour'), looks > 0], [false, true], String(end));
  }
  {
    // of two marks ended, the first can't be written: it has ended here all the same, and the other is written
    const g = await open({ labels: {} }), two = await open({ beside: g });
    g.host.refused('a', five); g.host.refused('a', week);
    failing(g, 'renameSync', () => g.host.answered('a', { model: '', sentAt: g.now() + 1 }), 1);
    assert.deepStrictEqual([marks(g, 'a'), onDisk(g).filter((m) => m.over).length], [[], 1]);
    // the account out again, by another window: what this one kept is older, and doesn't count
    two.at(15, 55); two.host.refused('a', five); two.host.refused('a', week);
    await until(() => marks(g, 'a').length === 2); assert.deepStrictEqual(marks(g, 'a'), ['refused five_hour', 'refused seven_day']);
    // signed in again, with files that can't be removed: said, as the account stays out
    failing(g, 'unlinkSync', () => g.signIn('a'));
    assert.deepStrictEqual([marks(g, 'a').length, traced(g, /profile groups: a: it was signed in again, but .* could not all be removed: EACCES: permission denied$/)], [2, 1]);
  }

  // ---- what a tab's process says is of the account it runs on, wherever the tab was moved meanwhile
  {
    const g = await open({ labels: BOTH }), t = g.tab(), move = (id) => g.v.fire({ type: 'setProfile', sid: t.id, id });
    await g.say(t, 'hold one'); move('b'); assert.deepStrictEqual([t.profile, t.ranOn], ['b', 'a']);
    g.agent(t).refuse(five, WORDS, { event: false }); assert.deepStrictEqual([marks(g, 'a'), marks(g, 'b')], [['refused five_hour'], []]);
    g.host.refused('b', five); g.at(15, 55); await g.say(t, 'hold two'); move('a'); assert.deepStrictEqual([t.profile, t.ranOn], ['a', 'b']);
    g.agent(t).finish(); assert.deepStrictEqual([marks(g, 'a'), marks(g, 'b')], [['refused five_hour'], []]);
  }
  // … and the model it marks is the one that process runs, not the tab's pick for the next account
  {
    const g = await open({ labels: BOTH }), t = g.tab(); t.setModel('opus'); await g.say(t, 'hold one');
    g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' }); t.setModel('fable'); g.agent(t).refuse(noModel, 'No such model.');
    assert.deepStrictEqual([marks(g, 'a'), marks(g, 'b')], [['model claude-opus-resolved'], []]);
  }
  // a limit reached counts by its event as by its message, and is shown as before; nothing else an event says marks
  {
    const g = await open({ labels: {} }), t = g.tab(), shown = () => g.lines(t).filter((l) => /^rate limit/.test(l));
    await g.say(t, 'hold one'); const a = g.agent(t);
    const NEEDS = { limit: 'seven_day', code: 'credits_required' }, REJECTED = 'rate limit: rejected';
    for (const more of [{ status: 'allowed' }, { status: 'allowed_warning' }, NEEDS, { ...NEEDS, credits: true }]) a.emit(event(more));
    assert.deepStrictEqual([marks(g, 'a'), shown()], [[], ['rate limit: allowed_warning', REJECTED, REJECTED]]);
    a.emit(event()); assert.deepStrictEqual([marks(g, 'a'), shown().length], [['refused five_hour'], 4]);
    a.refuse(five, WORDS); assert.deepStrictEqual([shown().length, g.events(t).some((e) => e.kind === 'text' && e.text === WORDS)], [5, true]);
  }
  // usage credits used up: out until the plan's limit resets that is used up for the model the tab runs. By the message
  // alone, and by the event alone
  {
    const g = await open({ labels: {} }), t = g.tab(), overage = { ...five, limit: 'overage', ends: at(26, 0, 0) };
    g.read('a', { weekly_all: 40, Fable: 100 }, { Fable: MONDAY }); await g.say(t, 'hold one'); const a = g.agent(t);
    for (const say of [() => a.refuse(overage, 'Out of usage credits.', { event: false }), () => a.emit(event(overage))]) {
      for (const [model, limit, ends] of [['claude-fable-5-2', 'seven_day_overage_included', MONDAY], ['claude-opus-5-6', 'overage', 0]]) {
        g.host.signedIn('a'); a.emit({ kind: 'model', id: model }); say();
        assert.deepStrictEqual(g.host.marksOf('a').map((m) => [m.why, m.says, m.limit, m.ends]), [['refused', 'overage', limit, ends]]);
      }
    }
  }
  // a model the account hasn't got: out for the one the process runs, and for no other. A sub-agent may run another,
  // and which isn't said, so its refusal marks no model; at a limit it counts as any
  {
    const g = await open({ labels: {} }), t = g.tab(), is = (model) => g.host.accounts({ ...tab, model }, { ids: ['a'] })[0].state.is;
    await g.say(t, 'hold one'); const a = g.agent(t), sub = (refusal) => a.emit({ kind: 'refusal', refusal, words: '', sub: true });
    sub(noModel); assert.deepStrictEqual(marks(g, 'a'), []);
    sub({ ...week, limit: 'seven_day_sonnet', model: 'sonnet' }); assert.deepStrictEqual(marks(g, 'a'), ['refused seven_day_sonnet']);
    a.emit({ kind: 'model', id: 'claude-fable-resolved' }); a.refuse(noModel, 'No such model.');
    assert.deepStrictEqual([marks(g, 'a'), is('fable'), is('opus')], [['model claude-fable-resolved', 'refused seven_day_sonnet'], 'noModel', 'room']);
    g.host.refused('b', noModel); assert.deepStrictEqual(marks(g, 'b'), [], 'not known which: none, as it would be on the whole account');
  }

  // ---- an answer ends the marks made before its message was sent
  /** A tab whose turn began at 3:54, at 3:55: its agent; how many marks its account has; and a turn's result. */
  const working = async () => {
    const g = await open({ labels: {} }), t = g.tab(); await g.say(t, 'hold one'); g.at(15, 55); const a = g.agent(t);
    return { g, t, a, out: () => marks(g, 'a').length, result: (more) => a.emit({ kind: 'result', ok: true, duration_ms: 1, models: ['claude-opus-5-6'], ...more }) };
  };
  {
    const { g, t, a, out, result } = await working();
    g.host.refused('a', week); g.at(15, 56); a.finish(); assert.strictEqual(out(), 1, 'it was sent before the account was out');
    g.at(15, 57); await g.say(t, 'two'); assert.strictEqual(out(), 0);
    // what isn't an answer: a failed turn, one that no model answered (/context, say), one on a model that isn't out
    g.host.refused('a', { ...week, limit: 'seven_day_opus', model: 'opus' }); g.at(15, 58); await g.say(t, 'hold three');
    for (const more of [{ ok: false }, { models: undefined }, { models: ['claude-fable-5-2'] }]) { result(more); assert.strictEqual(out(), 1, JSON.stringify(more)); }
    result({ models: ['claude-fable-5-2', 'claude-opus-5-6'] }); assert.strictEqual(out(), 0, 'two models answered, and it was out for one');
  }
  // a queued message was sent as it was queued, not as a turn took it up
  for (const [first, left] of [['mark', 0], ['say', 1]]) {
    const { g, t, a, out } = await working(), steps = { mark: () => g.host.refused('a', week), say: () => g.say(t, 'hold two') };
    g.at(15, 56); await steps[first](); g.at(15, 57); await steps[first === 'mark' ? 'say' : 'mark']();
    g.at(15, 58); a.finish(); assert.deepStrictEqual([a.sent.length, out()], [2, 1], 'the first was sent before');
    a.finish(); assert.strictEqual(out(), left, `${first} first`);
  }
  // of several that one turn takes up, the first counts
  {
    const { g, t, a, out, result } = await working();
    await g.say(t, 'hold two'); g.at(15, 56); g.host.refused('a', week); g.at(15, 57); await g.say(t, 'hold three');
    result({ ok: false }); a.interrupt(); assert.strictEqual(a.held, 'hold two\n\nhold three'); result(); assert.strictEqual(out(), 1);
  }
  // a turn Claude Code begins by itself: right behind another, and in an idle tab
  {
    const { g, a, out, result } = await working();
    g.host.refused('a', week); g.at(15, 56); result(); assert.strictEqual(out(), 1); g.at(15, 57); result(); assert.strictEqual(out(), 0);
    a.finish(); g.at(15, 58); g.host.refused('a', week); g.at(15, 59); a.emit({ kind: 'busy', busy: true }); result(); assert.strictEqual(out(), 0);
  }
  // credits pay for turn after turn, until the process says otherwise, or is another
  {
    const { g, t, a, out } = await working();
    a.emit(event({ credits: true })); a.finish(); g.at(15, 56); await g.say(t, 'two'); assert.strictEqual(out(), 1);
    a.emit(event({ status: 'allowed' })); g.at(15, 57); await g.say(t, 'three'); assert.strictEqual(out(), 0);
    a.emit(event({ credits: true })); assert.strictEqual(out(), 1);
    t.restart(); g.at(15, 58); await g.say(t, 'four'); assert.deepStrictEqual([g.runs(t).length, out()], [2, 0]);
  }

  // ---- a sign-in in this window clears the account's marks, once the account it landed on is found to be its own
  {
    const g = await open({ labels: BOTH }), { perch } = g.m, out = () => ['a', 'b'].map((id) => marks(g, id).length);
    wroteAccount(g, 'b', 'second'); g.mark('a', 'five_hour', FOUR); g.mark('b', 'five_hour', FOUR);
    await signIn(g, 'second'); assert.deepStrictEqual(out(), [1, 1], "b's account: refused there");
    await signIn(g, 'first'); assert.deepStrictEqual(out(), [0, 1]);
    // with no mark to clear it is news all the same: a tab that waits, as b is out, finds it signed in at once
    const t = g.tab(), look = () => g.host.choose(t, { peek: true }).to, found = [];
    g.signOut('a'); assert.strictEqual(look(), null); perch.profileWarns.get('a').at = Infinity;
    t.onward = { saved: () => null, queued: () => 0, view: () => null, look() { found.push(look()); } }; await signIn(g, 'first'); assert.strictEqual(found.pop(), 'a');
  }
  // … but not what a reading says of the new login: the one asked as it landed may be in before its account is judged.
  // One asked before the login says nothing of it, though it came in after, and neither does one with no time known for
  // its ask, as the file has a later ask's. A tab that waits is told once, of what is left
  for (const [asked, came, left] of [[0, 5, ['used five_hour']], [-1, 5, []], [9, 5, []]]) {
    const g = await open({ labels: BOTH }), t = g.tab(), T = g.now(), found = [];
    t.onward = { saved: () => null, queued: () => 0, view: () => null, look() { found.push(marks(g, 'a')); } };
    // a file's time has a part of a millisecond too, an ask's hasn't: one asked in the same millisecond counts as after
    await signIn(g, 'first', { time: T + 0.7, meanwhile: () => another(g, 'a', 100, T + asked, T + came) });
    g.m.perch.meter.emit('poll'); assert.deepStrictEqual([found, marks(g, 'a')], [[['used five_hour'], left], left], `asked at ${asked}`);
  }
  // the same for a profile that isn't listed yet: a first sign-in's is made once its account has passed, already out
  {
    const g = await open({ labels: {} }), { perch } = g.m, b = perch.profileOf('b'), T = g.now();
    const list = (fn) => perch.updateProfiles((l) => ({ ...l, profiles: fn(l.profiles) }), 'a test');
    g.mark('b', 'seven_day', MONDAY); g.read('b', { session: 100 }); wroteAccount(g, 'b', 'second', T);
    list((all) => all.filter((p) => p.id !== 'b')); assert.strictEqual(perch.profileOf('b'), null);
    await perch.checkLanded(b, T, { unlisted: true });
    list((all) => [...all, b]); assert.deepStrictEqual([marks(g, 'b'), onDisk(g).length], [['used five_hour'], 1]);
  }
  // a tab that waited may start a process there at once, so the account's folder is no longer held as one being
  // checked: it can be made ready for that process, with the MCP servers the machine has by now
  {
    const g = await open({ labels: BOTH }), t = g.tab(), { perch } = g.m, mcpServers = { docs: { command: 'docs' } }, found = [];
    fs.writeFileSync(path.join(g.m.home, '.claude.json'), JSON.stringify({ mcpServers }));
    t.onward = { saved: () => null, queued: () => 0, view: () => null, look() { perch.prepareProfile(perch.profileOf('a')); found.push(JSON.parse(fs.readFileSync(path.join(folderOf(g, 'a'), '.claude.json'), 'utf8')).mcpServers); } };
    await signIn(g, 'first'); assert.deepStrictEqual(found, [mcpServers]);
  }

  // ---- each change, another window's too, is told once: to the tabs that wait, the page and the Connections page
  {
    const one = await open({ labels: BOTH }), two = await open({ beside: one }), { perch } = one.m, t = one.tab(), w = one.tab();
    const n = { looks: 0, tabs: 0, signals: 0, saves: 0 }, count = (on, name, as) => { const real = on[name]; on[name] = (...args) => { n[as]++; return real && real.apply(on, args); }; };
    w.onward = { saved: () => null, queued: () => 0, view: () => null, messages: () => [] }; count(w.onward, 'look', 'looks'); count(perch, 'sendTabs', 'tabs'); count(perch, 'signalConnection', 'signals'); count(perch, 'persist', 'saves');
    const told = () => { const was = [n.looks, n.tabs > 0, n.signals > 0]; Object.assign(n, { looks: 0, tabs: 0, signals: 0 }); return was; }, ONCE = [1, true, true];
    t.alone = w.alone = true;
    two.host.setLabel('c', 'personal'); await until(() => n.looks); assert.deepStrictEqual([told(), one.host.groups()[0].ids], [ONCE, ['a', 'b', 'c']]);
    two.m.perch.updateProfiles((l) => P.moveProfile(l, 'b', 'a'), 'a test'); await until(() => n.looks); assert.deepStrictEqual([told(), one.host.groups()[0].ids], [ONCE, ['b', 'a', 'c']]);
    one.host.marksOf('a'); two.host.refused('a', five); await until(() => n.looks); assert.deepStrictEqual([told(), marks(one, 'a')], [ONCE, ['refused five_hour']]);
    one.host.refused('a', week); assert.deepStrictEqual(told(), ONCE);
    n.saves = 0; one.at(15, 55); assert.deepStrictEqual(told(), [0, false, false], 'nothing ended'); one.at(16, 1); assert.deepStrictEqual([told(), n.saves], [ONCE, 0], 'no group changed: nothing to save');
    one.host.setLabel('c', ''); assert.deepStrictEqual([told(), t.alone], [ONCE, true], 'its account is in a group still');
    // "This account only" goes with the group, and that is saved. While the list can't be read there is no group either
    const { list } = perch.profiles;
    Object.assign(perch.profiles, { ok: false, list: { ...list, profiles: [] } }); one.host.changed(); assert.deepStrictEqual([one.host.groups(), t.alone], [[], true]);
    Object.assign(perch.profiles, { ok: true, list }); told(); n.saves = 0;
    two.host.remove('personal'); await until(() => n.looks); assert.deepStrictEqual([told(), t.alone, w.alone, n.saves > 0], [ONCE, false, false, true]);
  }
  // a labels file that can't be read is said once, and once more as it can be again
  {
    const g = await open({ labels: BOTH }), text = fs.readFileSync(g.labelsFile, 'utf8');
    const says = () => { g.host.readLabels(); g.host.readLabels(); return [traced(g, /profile groups: .*profile-labels\.json can't be read/), traced(g, /profile groups: .*profile-labels\.json can be read again/)]; };
    fs.writeFileSync(g.labelsFile, '{'); assert.deepStrictEqual(says(), [1, 0]);
    fs.writeFileSync(g.labelsFile, text); assert.deepStrictEqual([says(), g.host.groups().length], [[1, 1], 1]);
  }

  // ---- a window that starts knows what was written until then, lets a tab that came back go of a group that is gone,
  // and has a look at the clock every 15 seconds, which doesn't keep its process running. Closed, it follows nothing
  {
    const g = await open({ labels: BOTH }), t = g.tab(), two = await open({ beside: g }), known = () => [g.host.groups().length, g.host.marksOf('a').length];
    g.host.dispose(); known(); two.host.remove('personal'); two.host.refused('a', five); assert.deepStrictEqual(known(), [1, 0]);
    const followed = new Set(), timers = new Set(), { watch } = fs, { setInterval, clearInterval } = global;
    fs.watch = (...args) => { const w = watch(...args), { close } = w; followed.add(w); w.close = () => { followed.delete(w); close.call(w); }; return w; };
    global.setInterval = (fn, ms) => { const timer = { fn, ms, keeps: true, unref() { timer.keeps = false; } }; timers.add(timer); return timer; };
    global.clearInterval = (timer) => { if (!timers.delete(timer)) clearInterval(timer); };
    try {
      g.host.start(); assert.deepStrictEqual([known(), followed.size, [...timers].map((x) => [x.ms, x.keeps])], [[0, 1], 2, [[15000, false]]]);
      g.m.perch.now = () => at(24, 16, 1); for (const { fn } of timers) fn(); assert.deepStrictEqual(onDisk(g), []);
      g.host.dispose(); assert.deepStrictEqual([followed.size, timers.size], [0, 0]);
      t.alone = true; g.host.start(); assert.strictEqual(t.alone, false);
      g.m.perch.dispose(); assert.deepStrictEqual([followed.size, timers.size], [0, 0]);
    } finally { fs.watch = watch; Object.assign(global, { setInterval, clearInterval }); }
  }
  // files that can't be followed are said, and the window comes up all the same
  {
    const g = await open({ labels: BOTH }), { watch } = fs;
    fs.watch = () => { throw new Error('ENOSPC: no space left.'); };
    try { g.host.start(); } finally { fs.watch = watch; }
    assert.deepStrictEqual([/profile groups: the labels are not followed: ENOSPC: no space left$/, /profile groups: the marks are not followed: ENOSPC: no space left$/].map((re) => traced(g, re)), [1, 1]);
  }

  // ---- a profile removed takes its label along; one that can't be deleted is said, and the profile goes all the same
  for (const readable of [true, false]) {
    const g = await open({ labels: ALL }); if (!readable) fs.writeFileSync(g.labelsFile, '{');
    g.m.ui.answers = ['Remove']; await g.m.commands['perch.profileAction']({ action: 'remove', id: 'b' });
    assert.deepStrictEqual([g.m.perch.profileOf('b'), traced(g, /profiles: b: its label could not be deleted: .*profile-labels\.json can't be read/), traced(g, /profiles: b removed/)], [null, readable ? 0 : 1, 1]);
    if (readable) assert.deepStrictEqual([JSON.parse(fs.readFileSync(g.labelsFile, 'utf8')).labels, g.host.groups()[0].ids], [{ a: 'personal', c: 'personal' }, ['a', 'c']]);
  }

  // ---- the actions, asked for what isn't there or can't be: why not, and nothing is changed
  const GONE = { kind: 'gone', reason: 'That profile is no longer listed.' }, NONE = { kind: 'gone', reason: 'No such group.' };
  {
    const g = await open({ labels: { a: 'personal', b: 'Personal', c: 'work', 'p-chatgpt': 'Codex' }, due: ['a', 'b', 'c', 'p-chatgpt'] }), { host } = g;
    const order = () => g.m.perch.orderedProfiles().map((p) => p.id).join(' '), was = fs.readFileSync(g.labelsFile, 'utf8');
    assert.deepStrictEqual([['a', 'gone'], ['a', 'p-chatgpt']].map((ids) => host.make({ name: 'x', ids })), [GONE, GONE]);
    assert.deepStrictEqual([host.make({ name: 'x', ids: ['a', 'a'] }).kind, host.make({ name: 'WORK', ids: ['a', 'b'] })], ['few', { kind: 'name', reason: 'Another group is named WORK.' }], "a single account's label is taken too");
    assert.deepStrictEqual([host.rename('work', 'x'), host.remove('work'), host.due('c', false), host.move('work', null)], [NONE, NONE, NONE, NONE], 'one account is no group');
    assert.deepStrictEqual([' ', 'Work'].map((to) => host.rename('personal', to)), [{ kind: 'name', reason: 'Give the group a name.' }, { kind: 'name', reason: 'Another group is named Work.' }]);
    assert.deepStrictEqual([host.move('personal', 'gone'), host.setLabel('gone', 'x'), host.setLabel('p-chatgpt', 'x'), host.due('gone', true), host.due('p-chatgpt', true)], [GONE, GONE, GONE, GONE, NONE]);
    assert.deepStrictEqual([fs.readFileSync(g.labelsFile, 'utf8'), order()], [was, 'a b c p-chatgpt']);
    // its own name in other letters is a rename as any, and its Due dates stay
    g.read('b', { weekly_all: 5 }, { weekly_all: at(25, 9, 0) });
    assert.deepStrictEqual([host.rename('personal', 'PERSONAL'), host.groups()], [null, [{ key: 'personal', name: 'PERSONAL', due: ['a', 'b'], ids: ['b', 'a'], list: ['a', 'b'], resets: { a: 0, b: at(25, 9, 0) } }]]);
    // it moves as one, its accounts as the list has them, whichever is used first
    assert.deepStrictEqual([null, 'c', 'b'].map((before) => [host.move('personal', before), order()]), [[null, 'c p-chatgpt a b'], [null, 'a b c p-chatgpt'], [null, 'a b c p-chatgpt']]);
    assert.deepStrictEqual([host.due('b', false), host.groups()[0].ids], [null, ['a', 'b']]);
    assert.deepStrictEqual([host.setLabel('b', ''), host.groups()], [null, []], 'a group of one is none');
    // a new one has none on, though an account of its name had, and takes no name from a profile of Codex's
    const shape = () => host.groups().map((x) => [x.key, x.name, x.due, x.list]);
    assert.deepStrictEqual([host.make({ name: 'work', ids: ['c', 'b'] }), shape(), order()], [null, [['work', 'work', [], ['c', 'b']]], 'a c b p-chatgpt']);
    // one that is there gets more accounts; on are those the form had on, and no other, whatever they had
    host.due('c', true); assert.deepStrictEqual([host.make({ name: 'Work', ids: ['a', 'b', 'c'], due: ['c', 'a'] }), shape(), order()], [null, [['work', 'Work', ['a', 'c'], ['a', 'b', 'c']]], 'a b c p-chatgpt']);
    assert.deepStrictEqual([host.make({ name: 'work', ids: ['a', 'b', 'c'], due: ['b'] }), shape()], [null, [['work', 'work', ['b'], ['a', 'b', 'c']]]]);
    assert.deepStrictEqual([host.make({ name: 'codex', ids: ['c', 'b'] }), shape()], [null, [['codex', 'codex', [], ['c', 'b']]]], 'another group: none on');
    assert.deepStrictEqual([host.make({ name: 'home', ids: ['b', 'a'], due: ['a', 'b'] }), shape()], [null, [['home', 'home', ['b', 'a'], ['b', 'a']]]], 'but for those said');
  }
  // another window's change of a moment ago counts
  {
    const one = await open({ labels: BOTH }), two = await open({ beside: one });
    two.host.rename('personal', 'home'); assert.deepStrictEqual(one.host.rename('personal', 'x'), NONE);
    two.host.setLabel('c', 'work'); assert.strictEqual(one.host.make({ name: 'work', ids: ['a', 'b'] }).kind, 'name');
    two.host.setLabel('c', 'home'); assert.deepStrictEqual([one.host.due('c', true), one.host.groups().map((x) => [x.key, x.due])], [null, [['home', ['c']]]]);
  }
  // a file that can't be read is not written: why, as a phrase; and the other file is as it was
  {
    const g = await open({ labels: BOTH }), { profilesFile } = g.m, [labels, profiles] = [g.labelsFile, profilesFile].map((f) => fs.readFileSync(f, 'utf8'));
    const phrase = (answer) => [answer.kind, /profile.*[^.]$/.test(answer.reason)], make = () => g.host.make({ name: 'x', ids: ['c', 'a'] });
    fs.writeFileSync(g.labelsFile, '{'); assert.deepStrictEqual([make(), g.host.setLabel('a', 'x'), g.host.forget('a')].map(phrase), [['write', true], ['write', true], ['write', true]]);
    assert.strictEqual(fs.readFileSync(profilesFile, 'utf8'), profiles);
    fs.writeFileSync(g.labelsFile, labels); fs.writeFileSync(profilesFile, '{'); assert.deepStrictEqual([make(), g.host.move('personal', null)].map(phrase), [['write', true], ['write', true]]);
    assert.strictEqual(fs.readFileSync(g.labelsFile, 'utf8'), labels);
  }

  // ---- the readings the meter asks for: of each account of the groups the tabs here follow, once, by its own login
  {
    const g = await open({ labels: BOTH }), t = g.tab(), folders = () => g.m.perch.signInFolders().map((f) => path.basename(path.dirname(f))).sort().join('');
    g.v.fire({ type: 'new', kind: 'codex' }); const u = g.tab(); assert.strictEqual(folders(), 'ab');
    t.alone = u.alone = true; assert.strictEqual(folders(), 'a', 'set to one account: its own'); u.alone = false; assert.strictEqual(folders(), 'ab');
    const unread = await open({ labels: BOTH }); fs.rmSync(Share.usageDir({}, unread.m.home), { recursive: true });
    unread.tab(); await until(() => unread.m.box.usageAsked.length > 1); assert.deepStrictEqual(unread.m.box.usageAsked.slice().sort(), ['made-up-a', 'made-up-b']);
  }

  // ---- a message goes to the first account with room
  {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'one'); t.setModel('opus'); t.setEffort('high'); t.setFast(true);
    g.mark('a', 'five_hour', FOUR); await g.say(t, 'two');
    assert.deepStrictEqual([g.runs(t), g.lines(t).slice(-1), t.model, t.effort, t.fast], [[['a', ['one']], ['b', ['two']]], [`${FIRST} is out until 4:00 PM. This tab carries on with ${SECOND}.`], 'opus', 'high', false]);
    assert.ok(t.agentSessionId && g.agent(t).o.resume === t.agentSessionId, 'the same conversation');
    await g.say(t, 'three'); assert.strictEqual(g.runs(t).length, 2, 'and stays there, with nothing said again');
    g.at(16, 1); await g.say(t, 'four'); assert.deepStrictEqual([t.profile, g.lines(t).pop()], ['a', `${FIRST} has room again, so this tab is back on it.`]);

    // something runs in its background: it stays, unless its own account is out
    g.mark('a', 'five_hour', at(24, 21, 0)); await g.say(t, 'five'); g.agent(t).emit({ kind: 'background', tasks: [{ id: 'x', type: 'bash', description: 'server' }] });
    g.at(21, 1); await g.say(t, 'six'); assert.strictEqual(t.profile, 'b'); g.mark('b', 'five_hour', at(24, 23, 0)); await g.say(t, 'seven'); assert.strictEqual(t.profile, 'a');

    // set to one account: it stays there, out or not; the group's row makes it follow again
    g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' }); assert.deepStrictEqual([t.alone, t.toState().alone], [true, true]); await g.say(t, 'eight'); assert.strictEqual(t.profile, 'b');
    g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' }); assert.deepStrictEqual([t.alone, 'alone' in JSON.parse(JSON.stringify(t.toState())), t.profile], [false, false, 'b']); await g.say(t, 'nine'); assert.strictEqual(t.profile, 'a', 'with its next message');

    // nobody signed in: held on the first one, with its Sign In, the words back in the box;
    // one signed out is passed over
    const h = await open({ labels: BOTH }), n = h.tab(); h.signOut('a'); await h.say(n, 'hello'); assert.deepStrictEqual([n.profile, h.lines(n)], ['b', []], 'no conversation yet: no line');
    h.signOut('b'); await h.say(n, 'again'); assert.deepStrictEqual([n.profile, h.box(n), h.actions(n).pop()], ['a', 'again', [{ id: 'profileSignIn:a', label: 'Sign In' }]]);

    // new tabs, forks and choices
    const k = await open({ labels: BOTH }), p = k.tab(); k.mark('a', 'five_hour', FOUR); await k.say(p, 'one'); assert.deepStrictEqual([k.tab().profile, k.tab().alone], ['b', false], 'on the account a message would go to');
    p.setModel('fable'); assert.deepStrictEqual(['a', 'b'].map((id) => k.m.perch.lastChoice(id).model), ['fable', 'fable']);
    k.v.fire({ type: 'setProfile', sid: p.id, id: 'a' }); assert.strictEqual((await k.fork(p)).alone, true); assert.strictEqual(k.tab().alone, false, 'one tab only');
  }
  // Due date on for both: to the account whose week resets sooner, and on again once it has
  {
    const g = await open({ labels: BOTH, due: ['a', 'b'] }), t = g.tab(); await g.say(t, 'one');
    g.read('a', { weekly_all: 40 }, { weekly_all: MONDAY }); g.read('b', { weekly_all: 60 }, { weekly_all: at(25, 9, 0) });
    await g.say(t, 'two'); assert.deepStrictEqual([g.runs(t), g.lines(t)], [[['a', ['one']], ['b', ['two']]], [`${SECOND}'s week resets sooner, so this tab is on it now.`]]);
    g.at(9, 0, 25); await g.say(t, 'three'); assert.deepStrictEqual([t.profile, g.lines(t).pop()], ['a', `${FIRST}'s week resets sooner, so this tab is on it now.`]);
  }
  // the line says so only of neighbours that have it on: of any other the first in the list has room again
  {
    const g = await open({ labels: ALL, due: ['b', 'c'] }), t = g.tab(); await g.say(t, 'one');
    g.read('a', { weekly_all: 40 }, { weekly_all: at(25, 9, 0) }); g.read('b', { weekly_all: 60 }, { weekly_all: MONDAY }); g.read('c', { weekly_all: 60 }, { weekly_all: at(26, 9, 0) });
    g.mark('a', 'five_hour', FOUR); await g.say(t, 'two'); assert.deepStrictEqual([t.profile, g.lines(t).length], ['c', 1]);
    g.at(16, 2); await g.say(t, 'three'); assert.deepStrictEqual([t.profile, g.lines(t).pop()], ['a', `${FIRST} has room again, so this tab is back on it.`]);
  }
  // … and only of an account the tab left as it was out: put in the group on another, or the order changed, it is told
  // which comes first
  {
    const g = await open({ labels: BOTH }), t = g.tab(), before = (x, y) => `${x} has room and comes before ${y} in the group, so this tab is on it now.`;
    g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' }); await g.say(t, 'one'); g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' });
    await g.say(t, 'two'); assert.deepStrictEqual([g.runs(t), g.lines(t)], [[['b', ['one']], ['a', ['two']]], [before(FIRST, SECOND)]]);
    g.host.moveWithin('b', 'a'); await g.say(t, 'three'); assert.deepStrictEqual([t.profile, g.lines(t).slice(1)], ['b', [before(SECOND, FIRST)]]);
  }
  // the line says why the tab's own account is passed over, whichever way it is out
  for (const [passOver, words, actions = []] of [
    [(g) => g.read('a', { session: 100 }, { session: FOUR }), 'is out until 4:00 PM'],
    [(g, t) => { t.setModel('fable'); g.host.refused('a', noModel, { model: 'claude-fable-resolved' }); }, "doesn't have Fable"],
    [(g) => g.host.refused('a', refusedFor('account_on_hold')), 'is on hold'],
    [(g) => g.host.refused('a', refusedFor('authentication_failed')), 'is signed out', SIGN_IN],
    [(g) => g.signOut('a'), 'is signed out', SIGN_IN],
  ]) {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'one'); passOver(g, t); await g.say(t, 'two');
    assert.deepStrictEqual([g.runs(t), g.lines(t).pop(), g.actions(t).pop()], [[['a', ['one']], ['b', ['two']]], `${FIRST} ${words}. This tab carries on with ${SECOND}.`, actions]);
  }
  // a tab that came from Codex has a conversation, though none with Claude yet
  {
    const g = await open({ labels: BOTH }), t = g.m.perch.addSession('codex', { profile: 'p-chatgpt' }); await g.say(t, 'one'); await switchTo(g, t, 'claude', 'a');
    g.mark('a', 'five_hour', FOUR); assert.strictEqual(t.agentSessionId, null); await g.say(t, 'two');
    assert.deepStrictEqual([t.profile, g.lines(t).pop()], ['b', `${FIRST} is out until 4:00 PM. This tab carries on with ${SECOND}.`]);
  }

  // ---- what keeps a tab where it is
  /** A tab that a limit brought to b, with a conversation there, a minute after the limit ended. */
  const onB = async () => { const g = await open({ labels: BOTH }), t = g.tab(); g.mark('a', 'five_hour', FOUR); await g.say(t, 'one'); g.at(16, 1); return { g, t }; };
  // no other account is any better: each is used up, or was refused, as its own is. Its own out, or signed out, it goes
  for (const [each, how, own, words, actions = []] of [
    [(g, id) => g.read(id, { session: 100 }), 'credit', (g) => g.mark('b', 'five_hour', at(24, 23, 0)), 'is out until 11:00 PM'],
    [(g, id) => g.host.refused(id, refusedFor('billing_error')), 'try', (g) => g.signOut('b'), 'is signed out', [{ id: 'profileSignIn:b', label: 'Sign In' }]],
  ]) {
    const { g, t } = await onB(); each(g, 'a'); each(g, 'b'); assert.deepStrictEqual(next(g, t), [how, 'a']);
    await g.say(t, 'two'); assert.deepStrictEqual([g.runs(t), g.lines(t)], [[['b', ['one', 'two']]], []], how);
    own(g); assert.deepStrictEqual(next(g, t), [how, 'a']);
    await g.say(t, 'three'); assert.deepStrictEqual([g.runs(t).slice(1), g.lines(t), g.actions(t)], [[['a', ['three']]], [`${SECOND} ${words}. This tab carries on with ${FIRST}.`], [actions]], how);
  }
  // every account out: it waits in the tab, which stays where it is. Nobody signed in: held on the first, whose note
  // alone says why
  {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'one'); g.agent(t).finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two');
    assert.deepStrictEqual([g.runs(t), t.profile, t.onward.state, g.lines(t).length], [[['a', ['one']]], 'a', 'waiting', 1]);
    const { g: h, t: u } = await onB(); h.signOut('a'); h.signOut('b'); await h.say(u, 'two');
    assert.deepStrictEqual([h.runs(u), h.agent(u).disposed, u.profile, h.lines(u).length, h.box(u)], [[['b', ['one']]], true, 'a', 1, 'two']); assert.match(h.lines(u)[0], /^This tab is on first@example\.com: /);
  }
  // one that stays sets nothing up on the account it stays off: that writes files there, as other processes read them
  const SERVER = { id: 'x', type: 'bash', description: 'server' }, ENDED = 'The work this chat left running in the background was ended by the move.';
  const background = (g, t, tasks) => g.agent(t).emit({ kind: 'background', tasks });
  {
    const { g, t } = await onB(), has = () => fs.existsSync(path.join(folderOf(g, 'a'), 'new.json'));
    background(g, t, [SERVER]); fs.writeFileSync(path.join(g.m.home, '.claude', 'new.json'), '{}'); await g.say(t, 'two');
    assert.deepStrictEqual([t.profile, has()], ['b', false]);
    background(g, t, []); await g.say(t, 'three'); assert.deepStrictEqual([t.profile, has()], ['a', true]);
  }
  // work in the background that a move between turns ends is said, after the line on the move; with nobody signed in,
  // ahead of the note that holds the message
  {
    const { g, t } = await onB(); background(g, t, [SERVER]); g.mark('b', 'five_hour', at(24, 23, 0)); await g.say(t, 'two');
    assert.deepStrictEqual([t.profile, g.lines(t)], ['a', [`${SECOND} is out until 11:00 PM. This tab carries on with ${FIRST}.`, ENDED]]);
    const { g: h, t: u } = await onB(); background(h, u, [SERVER]); h.signOut('a'); h.signOut('b'); await h.say(u, 'two');
    assert.deepStrictEqual([u.profile, h.lines(u).length, h.lines(u)[0], h.box(u)], ['a', 2, ENDED, 'two']); assert.match(h.lines(u)[1], /^This tab is on first@example\.com: /);
  }
  // a message sent during a turn stays with it; one in no group, or Codex's, goes where the tab is
  {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'hold one'); g.mark('a', 'five_hour', FOUR);
    await g.say(t, 'two'); assert.deepStrictEqual([g.runs(t), t.profile, g.lines(t)], [[['a', ['hold one', 'two']]], 'a', []]);
    const u = g.m.perch.addSession('codex', { profile: 'p-chatgpt' }); assert.strictEqual(u.onward.before(), null); await g.say(u, 'one'); assert.deepStrictEqual([u.profile, u.busy, g.lines(u)], ['p-chatgpt', false, []]);
    const none = await open({ labels: { a: 'personal', b: 'work' } }), n = none.tab(); none.mark('a', 'five_hour', FOUR); await none.say(n, 'one'); assert.deepStrictEqual([none.runs(n), none.lines(n)], [[['a', ['one']]], []]);
  }

  // ---- the old process gone, then the new one: they would write to one conversation. What is sent meanwhile waits
  {
    const g = await open({ labels: BOTH }), t = g.tab(), { perch } = g.m; await g.say(t, 'one'); g.mark('a', 'five_hour', FOUR);
    const [first] = perch.sessions, ends = hold(); await g.say(t, 'two'); await g.say(t, 'three');
    assert.deepStrictEqual([first === t, g.agent(t).disposed, g.runs(t), t.profile, g.lines(t).length], [true, true, [['a', ['one']]], 'b', 1]);
    ends(); await until(() => !t.sendWait); assert.deepStrictEqual([g.runs(t), g.lines(t).length], [[['a', ['one']], ['b', ['two', 'three']]], 1]);
    // one that doesn't go holds the message up for 15 seconds, and no longer, which the output says
    const slow = (s) => traced(g, new RegExp(`tab ${t.id.slice(0, 8)}: its process hasn't ended ${s} s after it was told to; the next one doesn't wait for it$`));
    assert.strictEqual(traced(g, /its process hasn't ended/), 0);
    // its agent can have a line for it too (claudeAgent.js, exited), which names the tab: a process gives one of them
    const own = new RegExp(`tab ${t.id.slice(0, 8)}: its agent's line$`), { trace } = g.agent(t).o; trace("its agent's line"); assert.strictEqual(traced(g, own), 1);
    assert.strictEqual(perch.letGoMs, 15000); perch.letGoMs = 5; g.at(16, 1); hold(); await g.say(t, 'four');
    await until(() => !t.sendWait); assert.deepStrictEqual([g.runs(t).slice(2), slow('0\\.005'), traced(g, /its process hasn't ended/)], [[['a', ['four']]], 1, 1]);
    trace("its agent's line"); assert.strictEqual(traced(g, own), 1);
    // the tab closed meanwhile: nothing goes, and it isn't moved
    perch.letGoMs = 15000; g.mark('a', 'five_hour', at(24, 21, 0)); const over = hold(); await g.say(t, 'five'); g.at(21, 1); await g.say(t, 'six');
    const n = g.lines(t).length; perch.closeSession(t.id); over(); await until(() => !t.sendWait); assert.deepStrictEqual([g.runs(t).length, t.profile, g.lines(t).length], [3, 'b', n]);
  }
  // … and the next finds that conversation, also where ~/.claude had none yet: its folder for them is made at a start
  {
    const g = await open({ labels: BOTH }), t = g.tab(), shared = path.join(g.m.home, '.claude', 'projects'), own = path.join(folderOf(g, 'a'), 'projects');
    fs.rmSync(shared, { recursive: true, force: true }); await g.say(t, 'one'); assert.strictEqual(fs.realpathSync(own), fs.realpathSync(shared));
  }
  // letGo by itself: everything of the process goes at once, and the promise says when that is gone
  {
    const g = await open({ labels: {} }), t = g.tab(), timers = new Set(), { setTimeout, clearTimeout } = global;
    const soon = async (p) => { let is = false; p.then(() => { is = true; }); await flush(); return is; };
    const work = async () => { delete knobs.keepDone; await g.say(t, 'hold on'); g.agent(t).emit({ kind: 'background', tasks: [{ id: 'x', type: 'bash', description: 'server' }] }); t.busySince = 7; };
    const state = () => [t.agent, t.busy, t.busySince, t.background];
    g.m.perch.letGoMs = 12345;   // no other timer's
    global.setTimeout = (fn, ms, ...more) => { const timer = setTimeout(fn, ms, ...more); if (ms === 12345) timers.add(timer); return timer; };
    global.clearTimeout = (timer) => { timers.delete(timer); clearTimeout(timer); };
    try {
      assert.deepStrictEqual([await soon(t.letGo()), timers.size], [true, 0], 'no process');
      await work(); const ends = hold(), gone = t.letGo();
      assert.deepStrictEqual([state(), await soon(gone), [...timers].map((x) => x.hasRef())], [[null, false, 0, []], false, [false]]);
      ends(); assert.deepStrictEqual([await soon(gone), timers.size], [true, 0]);
      await work(); hold(); t.letGo({ working: true }); assert.deepStrictEqual(state(), [null, true, 7, []], 'the tab works on'); t.busy = false;
      await work(); hold(); assert.deepStrictEqual([t.restart(), state()], [undefined, [null, false, 0, []]]);
      // one that ends in an error is gone too, and one that doesn't tell isn't waited for
      await work(); knobs.keepDone = Promise.reject(new Error('it broke')); assert.strictEqual(await soon(t.letGo()), true);
      await work(); hold(); delete g.agent(t).done; timers.clear(); assert.deepStrictEqual([await soon(t.letGo()), timers.size], [true, 0]);
    } finally { Object.assign(global, { setTimeout, clearTimeout }); delete knobs.keepDone; }
  }
  // a login refused in the old process says nothing of the new one, which stays for the message after
  {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'hold one'); g.agent(t).refuse(refusedFor('authentication_failed'), 'Failed to authenticate: OAuth token revoked.');
    assert.strictEqual(t.relogin, true); await g.say(t, 'two'); await g.say(t, 'three'); assert.deepStrictEqual(g.runs(t), [['a', ['hold one']], ['b', ['two', 'three']]]);
  }
  // an org that refuses the conversation of another account gets a copy, as after a pick by hand: the message, sent
  // again, finds the tab where it is. Back on the first account by then, that one goes on with its own
  for (const [time, id, fork] of [[[15, 55], 'b', true], [[16, 1], 'a', undefined]]) {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'one'); const own = t.agentSessionId; g.mark('a', 'five_hour', FOUR); await g.say(t, 'hold two');
    g.at(...time); g.agent(t).refuse(null, 'This session belongs to another account, so nothing was sent.'); await until(() => g.runs(t).length > 2 && !t.sendWait);
    assert.deepStrictEqual([g.runs(t).slice(1), g.agent(t).o.resume, g.agent(t).o.fork], [[['b', ['hold two']], [id, ['hold two']]], own, fork]);
  }

  // ---- asked once a message, as its turn comes: one that waited for its files goes by what became of the accounts
  {
    const g = await open({ labels: BOTH }), t = g.tab(), { perch, ibox } = g.m, { onward } = t, { before } = onward, asked = []; let found = null;
    onward.before = () => { asked.push(t.profile); return before.call(onward); };
    await g.say(t, 'one'); assert.deepStrictEqual(asked, ['a']);
    perch.searchOn = () => true; perch.searchUsable = true; ibox.files = () => new Promise((r) => { found = r; });
    for (const text of ['where are the files listed', 'two']) g.v.fire({ type: 'send', sid: t.id, text });
    await until(() => found); assert.strictEqual(asked.length, 1); g.mark('a', 'five_hour', FOUR); found(null); await until(() => !t.sendWait);
    assert.deepStrictEqual([asked, g.runs(t)], [['a', 'a', 'b'], [['a', ['one']], ['b', ['where are the files listed', 'two']]]]);
  }
  // … the file list asked for it goes with it over a move
  {
    const g = await open({ labels: BOTH }), t = g.tab(), { perch, ibox } = g.m;
    perch.searchOn = () => true; perch.searchUsable = true; ibox.files = () => ({ files: [{ path: '/elsewhere/b.py', start: 1, end: 9, score: 0.9 }] });
    g.mark('a', 'five_hour', FOUR); await g.say(t, 'where are the files listed');
    const [[account, [sent]]] = g.runs(t);
    assert.strictEqual(account, 'b'); assert.match(sent, /^where are the files listed\n\n<codebase_files>\n[^\n]*\n\/elsewhere\/b\.py:1-9\n<\/codebase_files>$/);
    assert.deepStrictEqual(g.events(t).filter((e) => e.kind === 'user').map((e) => e.tag), ['1 file']);
  }
  // … and those that wait for the old process go where the tab is by then, once each and in order
  for (const [id, alone] of [['a', true], ['c', true], ['codex', false]]) {
    const g = await open({ labels: ALL }), t = g.tab(); await g.say(t, 'one'); g.mark('a', 'five_hour', FOUR);
    const ends = hold(); await g.say(t, 'two'); await g.say(t, 'three'); assert.strictEqual(t.profile, 'b');
    if (id === 'codex') await switchTo(g, t, 'codex', 'p-chatgpt'); else g.v.fire({ type: 'setProfile', sid: t.id, id });
    ends(); await until(() => !t.sendWait);
    // on Codex the first of them has the conversation handed over ahead of it
    const runs = g.runs(t).map(([account, sent]) => [account, sent.map((x) => x.split('\n').pop())]);
    assert.deepStrictEqual([runs, t.alone], [[['a', ['one']], [id === 'codex' ? undefined : id, ['two', 'three']]], alone], id);
  }
  // what goes wrong there is in the output, and the message goes where the tab is
  for (const before of [() => { throw new Error('no luck'); }, () => Promise.reject(new Error('no luck'))]) {
    const g = await open({ labels: BOTH }), t = g.tab(); t.onward.before = before; g.mark('a', 'five_hour', FOUR); await g.say(t, 'one'); await g.say(t, 'two');
    assert.deepStrictEqual([g.runs(t), traced(g, /: no luck$/)], [[['a', ['one', 'two']]], 2]);
  }

  // ---- what an Always allowed goes along to the next account, and nowhere else
  const UPDATES = [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'Bash', ruleContent: 'echo made-up' }] }, { type: 'addDirectories', destination: 'session', directories: ['/granted-folder'] }];
  const GOT = { rules: ['Bash(echo made-up)'], folders: ['/granted-folder'] };
  /** A tab of a group of `labels`, on account a, whose process was allowed something for the session. */
  const allowed = async (labels = BOTH) => { const g = await open({ labels }), t = g.tab(); await g.say(t, 'one'); g.agent(t).emit({ kind: 'granted', updates: UPDATES }); return { g, t }; };
  /** The next message of `t` finds its account out, and goes to another: what the process there was started with. */
  const moved = async (g, t) => { g.mark(t.profile, 'five_hour', FOUR); await g.say(t, 'two'); return g.agent(t).o; };
  /** What the next message of `t` starts its process with. */
  const nextGrants = async (g, t) => { await g.say(t, 'next'); return g.agent(t).o.grants; };
  {
    const { g, t } = await allowed();
    assert.strictEqual(g.agent(t).o.grants, undefined);
    const o = await moved(g, t);
    assert.deepStrictEqual([t.profile, o.grants], ['b', GOT]);
    // it is neither shown, nor saved, nor in the output, and a headless run beside the tab has none of it
    g.m.perch.persist();
    const told = JSON.stringify([g.events(t), t.history, g.m.memento._dump(), g.m.ui.traces, t.claudeLaunch()]);
    assert.deepStrictEqual([/echo made-up|granted/.test(told), g.events(t).some((e) => e.kind === 'granted')], [false, false]);
    // a mode picked, the account it is on picked, and the group's row, keep it; a new tab and a fork have none
    t.setMode('acceptEdits'); g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' }); g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' });
    assert.deepStrictEqual(t.grants, GOT);
    for (const u of [g.tab(), await g.fork(t)]) assert.strictEqual(await nextGrants(g, u), undefined);
  }
  for (const [what, drop] of [
    ['a restart', (g, t) => t.restart()],
    ['a pick of another account by hand', (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' })],
    ['a switch to Codex and back', async (g, t) => { await switchTo(g, t, 'codex', 'p-chatgpt'); await switchTo(g, t, 'claude', 'a'); }],
  ]) {
    const { g, t } = await allowed(); await drop(g, t);
    assert.strictEqual(await nextGrants(g, t), undefined, what);
  }
  // … also with no process running: a restart, and a pick of another account while the old process is on its way out
  for (const drop of [(g, t) => t.restart(), (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'c' })]) {
    const { g, t } = await allowed(ALL); g.mark('a', 'five_hour', FOUR); const ends = hold(); await g.say(t, 'two');
    assert.deepStrictEqual([!!t.agent, t.grants], [false, GOT]); drop(g, t); assert.strictEqual(t.grants, null);
    ends(); await until(() => !t.sendWait); assert.strictEqual(g.agent(t).o.grants, undefined);
  }
  // … an Always adds to what an earlier one allowed, on the first account and on the next; one let go adds nothing
  {
    const more = (name) => ({ kind: 'granted', updates: [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: name }] }] });
    const { g, t } = await allowed(), first = g.agent(t); first.emit(more('WebSearch'));
    assert.deepStrictEqual((await moved(g, t)).grants, { rules: [...GOT.rules, 'WebSearch'], folders: GOT.folders });
    g.agent(t).emit(more('WebFetch')); first.emit(more('Grep'));
    g.at(16, 1); await g.say(t, 'three');
    assert.deepStrictEqual([t.profile, g.agent(t).o.grants], ['a', { rules: [...GOT.rules, 'WebSearch', 'WebFetch'], folders: GOT.folders }]);
  }
  // … a pick during a turn keeps it until that move is made, and a pick called off keeps it for good
  {
    const { g, t } = await allowed(), pick = (id) => g.v.fire({ type: 'setProfile', sid: t.id, id });
    await g.say(t, 'hold two'); pick('b'); assert.deepStrictEqual(t.grants, GOT);
    pick('a'); g.agent(t).finish();
    g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' });
    assert.deepStrictEqual((await moved(g, t)).grants, GOT);
  }
  {
    const { g, t } = await allowed(); await g.say(t, 'hold two'); g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' }); g.agent(t).finish();
    assert.strictEqual(await nextGrants(g, t), undefined, 'the turn over, the move is made');
  }
  // … the copy made where an org refuses another account's conversation has it, and the mode: nobody picked anything.
  // With a restart asked for, or a pick made during the turn, it has neither
  const REFUSED = 'This session belongs to another account, so nothing was sent.';
  for (const [what, meanwhile, kept] of [
    ['the refusal alone', () => {}, true],
    ['a restart asked for', (g, t) => { t.restartWhenIdle = true; }, false],
    ['a pick by hand during the turn', (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'a' }), false],
  ]) {
    const g = await open({ labels: BOTH }), t = g.tab(); t.setMode('plan'); await g.say(t, 'one');
    g.agent(t).emit({ kind: 'granted', updates: UPDATES }); g.agent(t).emit({ kind: 'mode', mode: 'default', changed: true });
    g.mark('a', 'five_hour', FOUR); await g.say(t, 'hold two'); meanwhile(g, t); g.agent(t).refuse(null, REFUSED); await until(() => !t.sendWait);
    if (g.runs(t).length < 3) await g.say(t, 'three');   // after a pick the message is back in the box
    await until(() => g.runs(t).length > 2);
    assert.deepStrictEqual([g.agent(t).o.grants, g.agent(t).o.permissionMode], kept ? [GOT, 'default'] : [undefined, 'plan'], what);
  }
  // … and a reload has none
  {
    const { g, t } = await allowed(); g.agent(t).emit({ kind: 'mode', mode: 'acceptEdits', changed: true }); await moved(g, t); g.m.perch.persist();
    const again = install(g.m.memento._dump(), { globals: g.m.globalState._dump() }); again.perch.start();
    const [u] = again.perch.sessions;
    assert.deepStrictEqual([u.id, u.ensureAgent().o.grants, u.agent.o.permissionMode], [t.id, undefined, 'default']);
  }

  // ---- the next process goes on in the mode the last one went to by itself, since the last pick in the footer
  /** A tab in mode `own`, of a group, whose first turn is over on account a. */
  const inMode = async (own) => { const g = await open({ labels: BOTH }), t = g.tab(); t.setMode(own); await g.say(t, 'one'); return { g, t }; };
  /** The tab's process says its mode: a change of it, or with `changed` false what a turn starts with. */
  const says = (g, t, mode, changed = true) => g.agent(t).emit({ kind: 'mode', mode, changed });
  const each = (...modes) => (g, t) => { for (const mode of modes) says(g, t, mode); };
  /** Modes picked in the footer, one after the other, and then the process's words. */
  const picks = (modes, ...words) => (g, t) => { for (const mode of modes) t.setMode(mode); each(...words)(g, t); };
  const planned = (g, t) => { const own = t.mode; t.setMode('plan'); says(g, t, 'plan'); says(g, t, own); };
  for (const [own, onA, starts, again] of [
    ['plan', each('default'), 'default', true], ['default', each('plan'), 'plan', true], ['default', each('acceptEdits'), 'acceptEdits', true],
    ['default', each('acceptEdits', 'plan', 'acceptEdits'), 'acceptEdits', true], ['auto', planned, 'auto', true], ['bypassPermissions', planned, 'bypassPermissions', true],
    ['auto', (g, t) => says(g, t, 'default', false), 'auto'], ['auto', each('default'), 'auto'], ['default', each('acceptEdits', 'default'), 'default'],
    ['default', each('dontAsk'), 'default'], ['default', each('acceptEdits', 'auto'), 'auto'], ['plan', (g, t) => says(g, t, 'default', false), 'plan'],
    ['default', (g, t) => { says(g, t, 'acceptEdits'); g.agent(t).ended = true; t.setMode('plan'); }, 'plan'],
    ['default', (g, t) => { says(g, t, 'acceptEdits'); t.setMode('bypassPermissions'); }, 'bypassPermissions'],
    // Bypass, which a process started in another mode can't be put in, waits for the next one, wherever that one goes
    ['default', picks(['bypassPermissions'], 'acceptEdits'), 'bypassPermissions'],
    // a change to `default` is noted as any other: it is also a pick of Ask whose word comes behind that of the pick
    // before it, with Plan picked after it too
    ['plan', each('auto', 'default'), 'default'],
    ['default', picks(['acceptEdits', 'default'], 'acceptEdits', 'default'), 'default'],
    ['default', picks(['auto', 'default'], 'auto', 'default'), 'default'],
    ['default', picks(['acceptEdits', 'default', 'plan'], 'acceptEdits', 'default', 'plan', 'default'), 'default'],
    ['default', picks(['auto', 'default', 'plan'], 'auto', 'default', 'plan', 'default'), 'default'],
    // … but where it has left Auto by itself under an Auto footer (above): that is from Auto alone
    ['bypassPermissions', picks(['bypassPermissions', 'default', 'auto'], 'bypassPermissions', 'default'), 'default'],
    // after a plan it goes on in the mode a next process would have started in, not in the one the account put it in
    ['auto', (g, t) => { says(g, t, 'default', false); each('plan', 'default')(g, t); }, 'auto'],
    ['bypassPermissions', picks(['auto'], 'plan', 'bypassPermissions'), 'auto'],
    ['plan', (g, t) => { says(g, t, 'dontAsk', false); each('plan', 'dontAsk')(g, t); }, 'default'],
    ['bypassPermissions', each('acceptEdits'), 'acceptEdits'],
  ]) {
    const { g, t } = await inMode(own); onA(g, t);
    const footer = t.mode, o = await moved(g, t), what = `${own} ${onA} ${starts}`;
    assert.deepStrictEqual([t.profile, o.permissionMode, t.mode], ['b', starts, footer], what);
    assert.strictEqual(o.mayBypass, footer === 'bypassPermissions' || undefined, `${what}: Bypass can be picked there where the footer says it`);
    if (!again) continue;
    says(g, t, starts, false); g.at(16, 1); await g.say(t, 'three');
    assert.deepStrictEqual([t.profile, g.agent(t).o.permissionMode], ['a', starts], `${what}, again`);
  }
  // … moved in the middle of a plan, the process that has it approved is told the mode it was entered from
  for (const [from, twice] of ['default', 'acceptEdits', 'auto', 'bypassPermissions'].flatMap((m) => [[m, false], [m, true]])) {
    const { g, t } = await inMode(from), bypass = from === 'bypassPermissions' || undefined; says(g, t, 'plan'); says(g, t, 'plan');
    let o = await moved(g, t);
    assert.deepStrictEqual([o.permissionMode, o.mayBypass], ['plan', bypass], from);
    if (twice) { says(g, t, 'plan', false); g.at(16, 1); await g.say(t, 'three'); o = g.agent(t).o; assert.deepStrictEqual([t.profile, o.permissionMode, o.mayBypass], ['a', 'plan', bypass], from); }
    says(g, t, 'plan', false); says(g, t, 'default');
    assert.deepStrictEqual(g.agent(t).modes, from === 'default' ? [] : [from], `${from} ${twice}`);
    // on the account after it, whether or not that process took the word
    g.mark(t.profile, 'five_hour', at(24, 23, 0)); g.at(16, 2); await g.say(t, 'four');
    assert.strictEqual(g.agent(t).o.permissionMode, from, `${from} ${twice}`);
  }
  // … moved in a plan entered from Edits with Bypass picked and refused: approved there, it is told Bypass, not Edits;
  // Edits said there, by an Always with the plan not approved, is only noted
  for (const [word, modes, next] of [['default', ['bypassPermissions'], 'bypassPermissions'], ['acceptEdits', [], 'acceptEdits']]) {
    const { g, t } = await inMode('acceptEdits'); t.setMode('bypassPermissions'); says(g, t, 'plan');
    const o = await moved(g, t);
    assert.deepStrictEqual([o.permissionMode, o.mayBypass], ['plan', true]);
    says(g, t, 'plan', false); says(g, t, word);
    assert.deepStrictEqual(g.agent(t).modes, modes, word);
    g.at(16, 1); await g.say(t, 'three'); assert.strictEqual(g.agent(t).o.permissionMode, next, word);
  }
  // … moved in a plan entered from Bypass, as Plan was picked right behind that: it can still go there, whatever the
  // footer says
  {
    const { g, t } = await inMode('default'); picks(['bypassPermissions', 'plan'], 'bypassPermissions', 'plan')(g, t);
    const o = await moved(g, t);
    assert.deepStrictEqual([t.mode, o.permissionMode, o.mayBypass], ['plan', 'plan', true]);
    says(g, t, 'plan', false); says(g, t, 'default');
    assert.deepStrictEqual(g.agent(t).modes, ['bypassPermissions']);
  }
  // … also where Bypass, then Ask, are picked there before a word comes
  {
    const { g, t } = await inMode('bypassPermissions'); says(g, t, 'plan'); await moved(g, t);
    picks(['bypassPermissions', 'default'], 'bypassPermissions', 'default')(g, t);
    g.at(16, 1); await g.say(t, 'three'); assert.strictEqual(g.agent(t).o.permissionMode, 'default');
  }
  // … which is for that one plan: after it, or after any other change or a mode picked, nothing is told
  for (const [then, modes, next] of [
    [(g, t) => { each('default', 'auto', 'plan', 'default')(g, t); }, ['auto'], 'default'],
    [(g, t) => { each('acceptEdits', 'plan', 'default')(g, t); }, [], 'default'],
    [(g, t) => { t.setMode('acceptEdits'); says(g, t, 'acceptEdits'); each('plan', 'default')(g, t); }, ['acceptEdits'], 'default'],
    [(g, t) => { t.setMode('plan'); says(g, t, 'default'); }, ['plan'], 'default'],
  ]) {
    const { g, t } = await inMode('auto'); says(g, t, 'plan'); await moved(g, t); then(g, t);
    assert.deepStrictEqual(g.agent(t).modes, modes, String(then));
    g.at(16, 1); await g.say(t, 'three'); assert.strictEqual(g.agent(t).o.permissionMode, next, String(then));
  }
  // … a plan the process was started in, or entered and approved itself, has nothing to tell
  for (const prepare of [(g, t) => t.setMode('plan'), (g, t) => each('acceptEdits', 'plan')(g, t)]) {
    const { g, t } = await inMode('default'); prepare(g, t); if (t.mode !== 'plan') await g.say(t, 'two'); else says(g, t, 'plan', false);
    says(g, t, 'default'); assert.deepStrictEqual(g.agent(t).modes.filter((m) => m !== 'plan'), []);
  }
  // … it is neither shown nor kept
  {
    const { g, t } = await inMode('default'); says(g, t, 'acceptEdits'); g.m.perch.persist();
    assert.deepStrictEqual([g.events(t).some((e) => e.kind === 'mode'), t.history.some((h) => h.kind === 'mode'), JSON.stringify(g.m.memento._dump()).includes('inMode')], [false, false, false]);
  }
  // a restart by hand, a pick of another account by hand, and a mode picked, also while no process runs, come first
  for (const [what, drop, mode] of [
    ['a restart by hand', (g, t) => t.restart(), 'default'],
    ['a pick of another account by hand', (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'a' }), 'default'],
    ['a mode picked', (g, t) => t.setMode('auto'), 'auto'],
  ]) {
    const { g, t } = await inMode('default'); says(g, t, 'plan'); await moved(g, t); await drop(g, t); g.at(16, 1); await g.say(t, 'three');
    assert.strictEqual(g.agent(t).o.permissionMode, mode, what);
  }
  // … and so does a mode picked for the chat in another window, but no other pick there (note 225, chatPicks.js)
  const elsewhere = (t, its, when) => {
    const none = { name: 0, ide: 0, on: 0, pack: 0 }, dir = path.join(path.dirname(t.view.waitsDir), 'picks');
    WaitStore.save(dir, t.id, { version: 1, kind: 'claude', resume: t.agentSessionId, modes: {}, ...its, pickedAt: { ...none, ...when } }); t.takePicks();
  };
  for (const [drop, mode] of [[(t) => t.setMode('acceptEdits'), 'acceptEdits'], [(t) => t.restart(), 'default'],
    [(t) => elsewhere(t, { modes: { [`claude:${t.agentSessionId}`]: { mode: 'acceptEdits', at: 1 } } }), 'acceptEdits'], [(t) => { elsewhere(t, { ide: !t.ide }, { ide: 1 }); assert.strictEqual(t.pickedAt.ide, 1); }, 'plan']]) {
    const { g, t } = await inMode('default'); says(g, t, 'plan'); g.mark('a', 'five_hour', FOUR);
    const ends = hold(); await g.say(t, 'two'); assert.strictEqual(!!t.agent, false); drop(t); ends(); await until(() => !t.sendWait);
    assert.strictEqual(g.agent(t).o.permissionMode, mode);
  }

  // ---- moveTo: the tab on another account of its group, with its model and effort
  {
    const g = await open({ labels: BOTH }), base = g.m.cats.claude, { perch } = g.m;
    g.m.cats.claude = { ...base, models: base.models.map((m) => ({ ...m, fast: true })) };
    const t = g.tab(); await until(() => t.catalog().models[0].fast); t.setModel('opus'); t.setEffort('max'); t.setFast(true); await g.say(t, 'hold one');
    const agent = g.agent(t), n = g.lines(t).length; t.perBackend = { a: { model: 'haiku', effort: '' }, b: { model: 'haiku', effort: '' }, c: { model: 'fable', effort: '' } };
    assert.deepStrictEqual([t.fast, agent.o.fast], [true, true]); t.moveTo('b');
    assert.deepStrictEqual([t.profile, t.chosenOn, t.model, t.effort, Object.keys(t.perBackend)], ['b', 'b', 'opus', 'max', ['c']]);
    assert.deepStrictEqual([t.fast, agent.fasts, t.agent === agent, t.busy, g.lines(t).length], [false, [false], true, true, n], 'said to its process, which goes on, and to nobody else');
    const [saved] = g.m.memento._dump()['perch.sessions.v1'].sessions; assert.deepStrictEqual([saved.profile, saved.fast, g.v.tab(t.id).profile.id], ['b', undefined, 'b']);
    // its skill pack is looked at on each account it comes to, and what one lacks is said there
    const lacks = () => g.lines(t).filter((l) => /not installed for this profile\. This chat works without a skill pack\.$/.test(l)).length;
    perch.packInstalled = () => false; t.moveTo('a'); t.moveTo('b'); assert.strictEqual(lacks(), 2);
    perch.packInstalled = () => true; t.moveTo('a'); assert.deepStrictEqual([lacks(), t.packMissing], [2, null]);
  }
  // the model and effort of a tab that follows a group are the group's; of one set to an account, or in none, its own
  {
    const g = await open({ labels: BOTH }), t = g.tab(), kept = () => ['a', 'b', 'c'].map((id) => { const c = g.m.perch.lastChoice(id); return c && [c.model, c.effort]; });
    const HAIKU = { model: 'haiku', effort: '' }, pick = (id) => g.v.fire({ type: 'setProfile', sid: t.id, id });
    t.choose('opus', 'high'); assert.deepStrictEqual(kept(), [['opus', 'high'], ['opus', 'high'], null]);
    t.setEffort('low'); assert.deepStrictEqual(kept(), [['opus', 'low'], ['opus', 'low'], null]);
    pick('a'); t.perBackend = { b: HAIKU, c: HAIKU }; t.setModel('fable'); assert.deepStrictEqual([kept().map((c) => c && c[0]), t.perBackend], [['fable', 'opus', null], { b: HAIKU, c: HAIKU }]);
    t.follow('personal'); t.setEffort('max'); assert.deepStrictEqual([kept(), t.perBackend], [[['fable', 'max'], ['fable', 'max'], null], { c: HAIKU }]);
    pick('b'); assert.deepStrictEqual([t.model, t.effort], ['fable', 'max'], 'what the tab had there once is forgotten');
    pick('c'); t.setModel('opus'); assert.deepStrictEqual(kept().map((c) => c[0]), ['fable', 'fable', 'opus']);
  }

  // ---- the rows picked
  {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => { g.v.fire({ type: 'setProfile', sid: t.id, ...msg }); return [t.profile, t.alone]; };
    const saved = () => g.m.memento._dump()['perch.sessions.v1'].sessions[0].alone, drawn = () => g.v.got.filter((m) => m.type === 'tabs').length; await g.say(t, 'one');
    const were = drawn(); assert.deepStrictEqual([pick({ id: 'a' }), saved(), drawn() > were, t.agent === g.agent(t), g.lines(t)], [['a', true], true, true, true, []], 'the account it is on already');
    assert.deepStrictEqual([pick({ group: 'personal' }), saved(), pick({ id: 'b' }), pick({ id: 'c' })], [['a', false], undefined, ['b', true], ['c', false]], 'c is in no group');
    // any other way to a profile: the tab follows the group there; where it is already, it stays as it is
    pick({ id: 'a' }); assert.deepStrictEqual([t.setProfile('a'), t.alone, t.setProfile('b'), t.alone, t.setProfile('b'), t.alone], [true, true, true, false, true, false]);
    // a group that is gone, as a profile that is
    pick({ id: 'b' }); const at = g.lines(t).length;
    assert.deepStrictEqual([pick({ group: 'work' }), pick({ id: 'gone' }), g.lines(t).slice(at)], [['b', true], ['b', true], ['group', 'profile'].map((what) => `The ${what} picked is gone (removed in another window, say), so this tab stays on ${SECOND}. Pick another in the footer.`)]);
  }
  // the group's row from a profile outside it: a pick by hand of the account a message would go to, by the model last
  // chosen in the group; none has room: the one back first; nobody signed in: the first
  for (const [out, account] of [
    [() => {}, 'a'], [(g) => g.mark('a', 'seven_day', MONDAY), 'b'], [(g) => g.mark('a', 'seven_day_opus', MONDAY), 'a'], [(g) => g.mark('a', SHARE, MONDAY), 'b'],
    [(g) => { g.mark('a', 'seven_day', MONDAY); g.mark('b', 'five_hour', FOUR); }, 'b'], [(g) => { g.signOut('a'); g.signOut('b'); }, 'a'],
  ]) {
    const g = await open({ labels: BOTH }), t = g.tab(); t.choose('fable', 'max'); g.v.fire({ type: 'setProfile', sid: t.id, id: 'c' }); t.setModel('opus'); await g.say(t, 'one'); out(g);
    g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' });
    assert.deepStrictEqual([t.profile, t.alone, t.model, t.effort, t.agent, g.lines(t).pop()], [account, false, 'fable', 'max', null, `This tab is on ${NAMES[account]} from the next message; the conversation continues, the prompt cache starts over.`], String(out));
  }
  // … whichever of its accounts that was chosen on, before they were a group
  {
    const g = await open({ labels: { a: 'personal' } }), t = g.tab(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    pick({ id: 'b' }); t.setModel('fable'); pick({ id: 'c' }); g.host.setLabel('b', 'personal'); g.mark('a', SHARE, MONDAY);
    pick({ group: 'personal' }); assert.deepStrictEqual([t.profile, t.model], ['b', 'fable']);
  }
  // a tab that lands on an account by the group's row, or as any tab that follows, has the group's model and effort: a
  // choice made on one account before they were a group counts for all
  const grown = async (limit = SHARE) => {
    const g = await open({ labels: { a: 'personal' } }), t = g.tab(); t.choose('fable', 'max'); g.host.setLabel('b', 'personal'); g.mark('a', limit, MONDAY);
    const add = (msg) => { const had = g.m.perch.sessions.length; g.v.fire({ type: 'new', kind: 'claude', ...msg }); return g.m.perch.sessions[had]; };
    return { g, t, add, is: (s) => [s.profile, s.model, s.effort] };
  };
  {
    const { add, is } = await grown(); assert.deepStrictEqual(is(add({ group: 'personal' })), ['b', 'fable', 'max']);
  }
  {
    const { add, is } = await grown(), own = add({ profile: 'b' }); own.setModel('opus'); assert.strictEqual(own.model, 'opus');
    assert.deepStrictEqual([is(add({ group: 'personal' })), is(add({ profile: 'b' })).slice(0, 2)], [['b', 'fable', 'max'], ['b', 'opus']]);
  }
  {
    const { g, t, is } = await grown(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    pick({ id: 'c' }); pick({ group: 'personal' }); assert.deepStrictEqual(is(t), ['b', 'fable', 'max']);
  }
  {
    const { g, is } = await grown('seven_day'), x = g.m.perch.addSession('codex', { profile: 'p-chatgpt' });
    await switchTo(g, x, 'claude'); assert.deepStrictEqual(is(x), ['b', 'fable', 'max']);
  }
  // what the tab had itself on one of them comes first, and picks the account too
  {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    t.setModel('fable'); pick({ id: 'c' }); g.tab().setModel('opus'); g.mark('a', SHARE, MONDAY);
    pick({ group: 'personal' }); assert.deepStrictEqual([t.profile, t.model], ['b', 'fable']);
  }
  {
    const g = await open({ labels: BOTH }), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    g.v.fire({ type: 'new', kind: 'claude', profile: 'b' }); const [t] = g.m.perch.sessions; t.setModel('haiku'); pick({ id: 'c' });
    g.m.perch.noteChoice('a', 'opus', ''); pick({ group: 'personal' }); assert.strictEqual(t.model, 'haiku');
  }
  // picked during a turn: a move to another account of the group is called off; one from outside it stays picked
  {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => { g.v.fire({ type: 'setProfile', sid: t.id, ...msg }); return [t.profile, t.alone, t.moveWhenIdle, t.model]; };
    t.setModel('fable'); await g.say(t, 'hold one'); g.m.perch.noteChoice('b', 'haiku', '');
    assert.deepStrictEqual([pick({ id: 'b' }), pick({ group: 'personal' }), g.lines(t).pop()], [['b', true, true, 'haiku'], ['a', false, false, 'fable'], `This tab stays on ${FIRST} after the current turn.`]);
    g.agent(t).finish(); assert.ok(t.agent, 'its process stays');
    pick({ id: 'c' }); await g.say(t, 'hold two'); pick({ id: 'b' }); assert.deepStrictEqual(pick({ group: 'personal' }).slice(0, 3), ['b', false, true]);
    g.agent(t).finish(); assert.deepStrictEqual([t.agent, t.profile], [null, 'b']);
  }
  // a move called off leaves the tab what it had where its process runs, the default too, whatever was chosen meanwhile
  // in another tab: the process goes on, and is told of no other model
  for (const other of ['b', 'c']) {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    await g.say(t, 'hold one'); g.tab().setModel('haiku'); pick({ id: other }); pick({ group: 'personal' });
    assert.deepStrictEqual([t.profile, t.moveWhenIdle, t.model, t.effort, g.agent(t).told], ['a', false, '', '', undefined], other);
  }
  {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    g.mark('a', 'five_hour', FOUR); await g.say(t, 'one'); t.setModel('opus'); t.setEffort('high'); await g.say(t, 'hold two');
    g.tab().setModel('haiku'); const told = g.agent(t).told.slice(); pick({ id: 'a' }); pick({ group: 'personal' });
    assert.deepStrictEqual([t.profile, t.moveWhenIdle, t.model, t.effort, g.agent(t).told], ['b', false, 'opus', 'high', told]);
  }
  // the default a tab set to an account had there is its own; in a group, only where an effort was chosen with it
  {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    pick({ id: 'a' }); pick({ id: 'c' }); g.m.perch.noteChoice('a', 'haiku', ''); pick({ id: 'a' });
    assert.deepStrictEqual([t.profile, t.model, t.effort], ['a', '', '']);
  }
  {
    const g = await open({ labels: BOTH }), t = g.tab(), pick = (msg) => g.v.fire({ type: 'setProfile', sid: t.id, ...msg });
    pick({ id: 'a' }); t.choose('', 'max'); pick({ id: 'c' }); g.m.perch.noteChoice('a', 'haiku', ''); pick({ group: 'personal' });
    assert.deepStrictEqual([t.profile, t.model, t.effort], ['a', '', 'max']);
  }

  // ---- a switch to Codex, and back: as the tab was where it was, unless that account has left the group meanwhile
  for (const [back, meanwhile, alone] of [['a', () => {}, true], [undefined, () => {}, true], ['b', () => {}, false], ['a', (g) => g.host.remove('personal'), false]]) {
    const g = await open({ labels: BOTH }), t = g.tab(); g.v.fire({ type: 'setProfile', sid: t.id, id: 'a' }); await g.say(t, 'one');
    await switchTo(g, t, 'codex', 'p-chatgpt'); assert.deepStrictEqual([t.alone, t.toState().left.claude.alone], [false, true]);
    meanwhile(g); await switchTo(g, t, 'claude', back);
    const [saved] = g.m.memento._dump()['perch.sessions.v1'].sessions; assert.deepStrictEqual([t.profile, t.alone, !!saved.alone], [back || 'a', alone, alone], `${back} ${meanwhile}`);
  }
  // one that follows comes back with what it left with, on whichever account of the group it lands
  for (const [profile, account] of [[undefined, 'a'], ['b', 'b']]) {
    const g = await open({ labels: BOTH }), t = g.tab(); t.choose('fable', 'max'); await g.say(t, 'one'); await switchTo(g, t, 'codex', 'p-chatgpt');
    g.tab().setModel('haiku'); g.mark('a', SHARE, MONDAY); await switchTo(g, t, 'claude', profile);
    assert.deepStrictEqual([t.profile, t.alone, t.model, t.effort], [account, false, 'fable', 'max'], String(profile));
  }
  // one that followed follows still
  {
    const g = await open({ labels: BOTH }), t = g.tab(); await g.say(t, 'one'); await switchTo(g, t, 'codex', 'p-chatgpt'); assert.strictEqual('alone' in t.left.claude, false);
    await switchTo(g, t, 'claude', 'a'); assert.strictEqual(t.alone, false);
  }

  // ---- a tab comes back as it was, set to one account or not; a copy of a session is set as the tab open on it
  {
    const g = await open({ labels: BOTH }), t = g.tab(), u = g.tab(), { perch } = g.m; for (const x of [t, u]) await g.say(x, 'one');
    g.v.fire({ type: 'setProfile', sid: t.id, id: 'a' });
    for (const x of [t, u]) await perch.forkPast({ kind: 'claude', id: x.agentSessionId, title: x.title });
    await perch.forkPast({ kind: 'claude', id: 'closed', title: 'one that no tab has open' });
    assert.deepStrictEqual(perch.sessions.map((s) => s.alone), [true, false, true, false, false]);
    perch.persist(); const again = install(g.m.memento._dump(), { globals: g.m.globalState._dump() }); again.perch.start();
    assert.deepStrictEqual(again.perch.sessions.map((s) => s.alone), [true, false, true, false, false]);
  }

  // ---- a new tab starts on the account its first message would go to, on its model
  {
    const g = await open({ labels: ALL }), { perch, ui } = g.m, add = (msg) => { const had = perch.sessions.length; g.v.fire({ type: 'new', kind: 'claude', ...msg }); const s = perch.sessions[had]; return s && [s.profile, s.alone, s.model, s.effort]; };
    const first = g.tab(); await g.say(first, 'one'); g.mark('a', 'seven_day_opus', MONDAY);
    assert.deepStrictEqual([add(), perch.newTabProfile(undefined, 'a session').profile, perch.addSession('claude', { resume: 'a session' }).profile], [['b', false, '', ''], 'b', 'b']);
    // Codex to Claude for the first time, with no profile picked; the models offered are those of where it goes
    const x = perch.addSession('codex', { profile: 'p-chatgpt' }), asked = [], { profileCatalog } = perch;
    perch.profileCatalog = (p) => { asked.push(p.id); return profileCatalog.call(perch, p); }; x.destinationCatalog('claude'); delete perch.profileCatalog; assert.deepStrictEqual(asked.pop(), 'b');
    await switchTo(g, x, 'claude'); assert.deepStrictEqual([x.profile, x.alone], ['b', false]);
    g.m.changeConfig({ 'claude.model': 'haiku' }); assert.deepStrictEqual(add(), ['a', false, 'haiku', ''], 'a is out of Opus only'); g.m.changeConfig({ 'claude.model': '' });
    // the "+" list: an account's row, the group's, with a model or the one last used, and a group that is gone
    first.choose('fable', 'max');
    assert.deepStrictEqual([add({ profile: 'a' }), add({ group: 'personal' }), add({ group: 'personal', model: 'opus', effort: 'low' })], [['a', true, 'fable', 'max'], ['a', false, 'fable', 'max'], ['b', false, 'opus', 'low']]);
    const warned = ui.warnings.length; assert.deepStrictEqual([add({ group: 'work' }), add({ kind: 'codex', group: 'personal' }), ui.warnings.slice(warned)], [undefined, undefined, Array(2).fill('Perch: that group is no longer listed.')]);
    // none has room: the one back first. Nothing is set up for it before a message goes
    g.mark('a', 'seven_day', MONDAY); g.mark('b', 'seven_day', at(26, 9, 0)); g.mark('c', 'five_hour', FOUR); fs.writeFileSync(path.join(g.m.home, '.claude', 'new.json'), '{}');
    assert.deepStrictEqual([add()[0], fs.existsSync(path.join(folderOf(g, 'c'), 'new.json'))], ['c', false]);
    // the profile used last is in no group: on that one, as ever, and set to nothing
    g.host.setLabel('c', ''); perch.noteProfileUsed('c'); assert.deepStrictEqual([add().slice(0, 2), add({ profile: 'c' }).slice(0, 2)], [['c', false], ['c', false]]);
  }

  // ---- the tab a first start opens, and Get started's, go by where a new tab would start: in a group, the account a
  // message would go to, whichever was used last
  for (const [labels, ready, first, opened] of [
    [BOTH, true, { kind: 'claude', profile: 'b' }, 'opened'], [{ a: 'personal', b: 'work' }, false, { kind: 'codex', profile: 'p-chatgpt' }, 'notReady'],
  ]) {
    const g = await open({ labels }), t = g.tab(), { perch } = g.m; await g.say(t, 'one'); g.signOut('a');
    assert.deepStrictEqual([perch.newTabReady(), await perch.firstTab()], [ready, first]);
    let got; perch.openFirstTab().then((x) => { got = x; }); await until(() => got);   // its timer doesn't keep node running
    assert.deepStrictEqual([got, perch.sessions.slice(1).map((s) => s.profile)], [opened, opened === 'opened' ? ['b'] : []]);
    // and the one Get started's Done opens where no tab is (perch.openTabIfNone)
    for (const s of [...perch.sessions]) perch.closeSession(s.id);
    assert.deepStrictEqual([await perch.openTabIfNone(), perch.sessions.map((s) => ({ kind: s.kind, profile: s.profile }))], ['opened', [first]]);
  }

  // ---- a run beside no tab, on Haiku: on the account a message would go to, and never on usage credits
  for (const [out, prepare, answer] of [
    [() => {}, true, 'a'], [(g) => g.mark('a', 'five_hour', FOUR), true, 'b'], [(g) => g.mark('a', 'seven_day_opus', MONDAY), true, 'a'],
    [(g) => { g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); }, true, NO_ROOM], [(g) => { g.read('a', { session: 100 }); g.read('b', { session: 100 }); }, true, NO_ROOM],
    [(g) => { g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); }, false, NO_ROOM], [(g) => g.mark('a', 'five_hour', FOUR), false, 'b'],
    [(g) => { for (const id of ['a', 'b']) g.host.refused(id, refusedFor('billing_error')); }, true, 'a'],
    [(g) => { g.signOut('a'); g.signOut('b'); }, true, /^first@example\.com: .*sign/i],
    [(g) => { g.mark('a', 'five_hour', FOUR); g.host.remove('personal'); }, true, 'a'],
  ]) {
    const g = await open({ labels: BOTH }), t = g.tab(), { perch } = g.m; await g.say(t, 'one'); out(g);
    g.m.changeConfig({ 'claude.executable': '/opt/claude' }); fs.writeFileSync(path.join(g.m.home, '.claude', 'new.json'), '{}');
    const run = perch.backgroundClaude({ prepare }), said = `${out} ${prepare}`;
    if (!NAMES[answer]) { assert.match(run.why, typeof answer === 'string' ? new RegExp(`^${answer}$`) : answer, said); continue; }
    assert.deepStrictEqual([run.why, run.profile, run.env.CLAUDE_CONFIG_DIR], [undefined, answer, folderOf(g, answer)], said);
    assert.strictEqual(fs.existsSync(path.join(folderOf(g, answer), 'new.json')), prepare, 'its folder is made ready for a run, not for the question whether one could go');
  }

  // ---- what the page is sent of the groups (the footer's list, the pill, the "+" list)
  const say = (text, tone = '') => ({ text, tone }), USE = say('in use', 'green'), NEXT = say('next'), NO = say(''), OUT = say('out until 4:00 PM', 'yellow');
  const sentOf = (g, t) => { g.m.perch.sendTabs(); const m = g.v.lastTabs(); return { ...m, tab: m.tabs.find((x) => x.id === t.id).group }; };
  {
    const g = await open({ labels: { ...BOTH, c: 'work' } }), t = g.tab(), got = () => { const { groups, tab } = sentOf(g, t); return [groups[0].to, groups[0].rows, tab]; };
    const following = (rows, short = 'first@…') => ({ key: 'personal', alone: false, short, rows });
    const { groups, canGroup, tab } = sentOf(g, t);
    assert.deepStrictEqual([groups, canGroup, tab], [
      [{ key: 'personal', name: 'personal', due: [], ids: ['a', 'b'], resets: {}, to: 'a', rows: { a: NO, b: NO } }],
      [{ id: 'a', label: 'personal', resets: '' }, { id: 'b', label: 'personal', resets: '' }, { id: 'c', label: 'work', resets: '' }], following({ a: USE, b: NEXT }),
    ]);
    // set to one account: none is next. A tab outside the group, and a Codex tab, have none
    t.alone = true; assert.deepStrictEqual(got()[2], { ...following({ a: say('this tab stays here'), b: NO }), alone: true }); t.alone = false;
    t.setProfile('c'); assert.strictEqual(got()[2], null); t.setProfile('a');
    const x = g.m.perch.addSession('codex', { profile: 'p-chatgpt' }); assert.strictEqual(sentOf(g, x).tab, null);
    // on the second with room on the first: that is where its next message goes, unless it stays for what runs there
    t.setProfile('b'); assert.deepStrictEqual(got()[2], following({ a: NEXT, b: USE }, 'second@…'));
    // another model's limit is said where nothing else is, the last to end of them, and never that a model is missing
    g.mark('a', 'seven_day_sonnet', at(24, 18, 0)); g.mark('a', SHARE, at(24, 20, 0)); g.host.refused('a', { ...noModel, model: 'claude-mythos-5' }, { model: 'claude-mythos-5' });
    t.alone = true; assert.deepStrictEqual(got(), ['a', { a: say('Fable out until 8:00 PM', 'yellow'), b: NO }, { ...following({ a: say('Fable out until 8:00 PM', 'yellow'), b: say('this tab stays here') }, 'second@…'), alone: true }]); t.alone = false;
    // the model of its own is out: by the tab's model in the tab, by the group's last choice elsewhere
    t.setProfile('a'); t.model = 'fable'; assert.deepStrictEqual(got(), ['a', { a: say('Fable out until 8:00 PM', 'yellow'), b: NO }, following({ a: say('Fable out until 8:00 PM', 'yellow'), b: NEXT })]);
    t.setModel('fable'); assert.deepStrictEqual(got().slice(0, 2), ['b', { a: say('Fable out until 8:00 PM', 'yellow'), b: NO }]); t.setModel('');
    // the first out, then both: the one back first; signed out
    g.mark('a', 'five_hour', FOUR); assert.deepStrictEqual(got(), ['b', { a: OUT, b: NO }, following({ a: OUT, b: NEXT })]);
    g.mark('b', 'seven_day', MONDAY); const late = say('out until Monday 9:00 PM', 'yellow'); assert.deepStrictEqual(got(), ['a', { a: OUT, b: late }, following({ a: OUT, b: late })]);
    g.signOut('a'); assert.deepStrictEqual(got(), ['b', { a: say('signed out', 'yellow'), b: late }, following({ a: say('signed out', 'yellow'), b: late })]);
    // labels that can't be read: no group, and the accounts are still there to group, as if with no label
    fs.writeFileSync(g.labelsFile, '{'); await until(() => !g.host.groups().length); const none = sentOf(g, t);
    assert.deepStrictEqual([none.groups, none.canGroup, none.tab], [[], ['a', 'b', 'c'].map((id) => ({ id, label: '', resets: '' })), null]);
  }
  {
    const g = await open({ labels: BOTH }), t = g.tab(); g.host.refused('b', noModel, { model: 'claude-fable-5-2' });
    assert.deepStrictEqual(sentOf(g, t).tab.rows.b, NEXT); t.alone = true; assert.deepStrictEqual(sentOf(g, t).tab.rows.b, NO); t.alone = false;
    // it stays on its own while something runs in its background: the first of the others with room is the one after
    g.host.setLabel('c', 'personal'); t.setProfile('c'); g.mark('a', 'five_hour', FOUR); t.background = [{ id: 'x' }];
    assert.deepStrictEqual(sentOf(g, t).tab.rows, { a: OUT, b: NEXT, c: USE });
    // three with room: where the next message goes, not the first beside it
    g.at(16, 2); assert.deepStrictEqual(sentOf(g, t).tab.rows, { a: NEXT, b: NO, c: USE });
  }
  // Due date on for both: the model last chosen goes by the order they are used in, as a tab opened does; the page has
  // them in the list's, each with when its week resets
  {
    const g = await open({ labels: ALL, due: ['a', 'b'] }), t = g.tab(), reset = (id, day) => g.read(id, { session: 0, weekly_all: 10 }, { weekly_all: at(day, 9, 0) });
    reset('a', 28); reset('b', 26); g.m.perch.noteChoice('a', 'haiku', ''); g.m.perch.noteChoice('b', 'fable', ''); g.mark('b', SHARE, MONDAY);
    const [group] = sentOf(g, t).groups; assert.deepStrictEqual([group.due, group.ids, group.to, group.resets], [['a', 'b'], ['a', 'b', 'c'], 'a', { a: 'Mon 9 AM', b: 'Sat 9 AM' }], 'none of one not read');
    g.v.fire({ type: 'new', kind: 'claude', group: 'personal' }); assert.deepStrictEqual(g.m.perch.sessions.at(-1).profile, 'a');
    // New group… has each account's too, whichever group it is in, or none
    const WEEKS = ['Mon 9 AM', 'Sat 9 AM', 'Tue 9 AM', 'Wed 9 AM'], weeks = () => { const m = sentOf(g, t); return [m.groups.map((x) => x.ids.join('')), m.canGroup.map((x) => x.resets)]; };
    g.m.perch.updateProfiles((l) => ({ ...l, profiles: [...l.profiles, { ...l.profiles[2], id: 'd', name: 'fourth@example.com', folder: l.profiles[2].folder.replace('/c/', '/d/') }] }), 'a test');
    reset('c', 29); reset('d', 30); assert.deepStrictEqual(weeks(), [['abc'], WEEKS]);
    g.host.make({ name: 'work', ids: ['c', 'd'] }); assert.deepStrictEqual(weeks(), [['ab', 'cd'], WEEKS]);
    g.host.remove('personal'); assert.deepStrictEqual(weeks(), [['cd'], WEEKS]);
  }
  // a drawing makes the groups once, however many tabs there are; it reads each account's week once, in a group or not,
  // and neither sets anything up nor asks for a list
  for (const labels of [ALL, BOTH]) {
    const g = await open({ labels }), { perch } = g.m, count = (on, name) => { const real = on[name], calls = []; on[name] = function (...a) { calls.push(a); return real.apply(this, a); }; return calls; };
    for (let i = 0; i < 30; i++) perch.addSession('claude', { profile: 'abc'[i % 3], alone: i % 2 === 0 });
    const made = count(g.host, 'listed'), weeks = count(g.host, 'weekEnds'), prepared = count(perch, 'prepareProfile'), lists = g.m.loads.claude;
    perch.sendTabs(); assert.deepStrictEqual([perch.sessions.length, made.length, weeks.length, prepared.length, g.m.loads.claude - lists], [30, 1, 3, 0, 0]);
  }

  // ---- each row does what it says: in the "+" list …
  for (const out of [() => {}, (g) => g.mark('a', 'five_hour', FOUR), (g) => { g.mark('a', 'seven_day', MONDAY); g.mark('b', 'five_hour', FOUR); }]) {
    const g = await open({ labels: BOTH }), t = g.tab(); out(g); const { to } = sentOf(g, t).groups[0];
    const add = (msg) => { g.v.fire({ type: 'new', kind: 'claude', ...msg }); const s = g.m.perch.sessions.at(-1); return [s.profile, s.alone]; };
    assert.deepStrictEqual([add({ group: 'personal' }), add({ profile: 'a' }), add({ profile: 'b' })], [[to, false], ['a', true], ['b', true]], String(out));
  }
  // … and from a Codex tab
  const fromCodex = async (before = () => {}, labels = BOTH) => {
    const g = await open({ labels }), t = g.tab(); before(g, t); await g.say(t, 'one'); await switchTo(g, t, 'codex', 'p-chatgpt');
    return { g, t, go: async (msg) => { g.v.fire({ type: 'switchVendor', sid: t.id, kind: 'claude', model: null, effort: null, ...msg }); await until(() => t.kind === 'claude'); return [t.profile, t.alone, t.model, t.effort]; } };
  };
  // the group's row: the account a message would go to now, for the model picked, whichever the row showed
  for (const [out, msg, is] of [
    [() => {}, {}, ['a', false, 'fable', 'max']], [(g) => g.mark('a', 'five_hour', FOUR), {}, ['b', false, 'fable', 'max']], [(g) => g.mark('a', SHARE, MONDAY), {}, ['b', false, 'fable', 'max']],
    [(g) => g.mark('a', SHARE, MONDAY), { model: 'opus', effort: 'low' }, ['a', false, 'opus', 'low']], [(g) => g.mark('a', 'seven_day_opus', MONDAY), { model: 'opus', effort: '' }, ['b', false, 'opus', '']],
  ]) {
    const { g, go } = await fromCodex((g, t) => t.choose('fable', 'max')); out(g);
    assert.deepStrictEqual(await go({ profile: 'a', group: 'personal', ...msg }), is, `${out} ${JSON.stringify(msg)}`);
  }
  // … which takes back a tab that was set to one account; and an account's own row sets one that followed
  {
    const { g, t, go } = await fromCodex((g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'a' }));
    assert.deepStrictEqual((await go({ profile: 'a', group: 'personal' })).slice(0, 2), ['a', false]);
    await g.say(t, 'two'); await switchTo(g, t, 'codex', 'p-chatgpt'); assert.deepStrictEqual((await go({ profile: 'a', alone: true })).slice(0, 2), ['a', true]);
    const [saved] = g.m.memento._dump()['perch.sessions.v1'].sessions; assert.strictEqual(saved.alone, true);
  }
  // an account's own row: that account's own model, not the group's, nor what the tab left with on another of them
  {
    const own = (g, t) => { g.m.perch.noteChoice('b', 'haiku', ''); t.model = 'fable'; };
    assert.deepStrictEqual(await (await fromCodex(own)).go({ profile: 'b', alone: true }), ['b', true, 'haiku', '']);
    assert.deepStrictEqual(await (await fromCodex(own)).go({ profile: 'a', alone: true }), ['a', true, 'fable', ''], 'the one it left');
    assert.deepStrictEqual(await (await fromCodex(own)).go({ profile: 'b', alone: true, model: 'opus', effort: 'low' }), ['b', true, 'opus', 'low']);
    assert.deepStrictEqual(await (await fromCodex(own)).go({ profile: 'b' }), ['b', false, 'fable', ''], "an older page's: as before");
  }
  {
    const { t, go } = await fromCodex((g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'c' })); t.view.noteChoice('a', 'opus', 'high'); t.view.noteChoice('b', 'haiku', '');
    assert.deepStrictEqual(await go({ profile: 'b', alone: true }), ['b', true, 'haiku', ''], "the group's is the first one's");
  }
  // gone since the list was drawn: the group, and the tab is where it would be with none picked; the account's label
  {
    const { g, t, go } = await fromCodex((g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'c' })); g.host.remove('personal');
    assert.deepStrictEqual((await go({ profile: 'a', group: 'personal' })).slice(0, 2), ['c', false]); await until(() => /is gone/.test(g.lines(t).at(-1)));
    assert.strictEqual(g.lines(t).at(-1), `The group picked is gone (removed in another window, say), so this tab is on ${NAMES.c} instead. Pick another in the footer.`);
  }
  {
    const { g, go } = await fromCodex(); g.host.remove('personal'); assert.deepStrictEqual((await go({ profile: 'b', alone: true })).slice(0, 2), ['b', false]);
  }

  // both used up, as their readings say: neither has room, so none is `next`, and `to` is the first of them, which has
  // refused nothing, wherever the other is back sooner. A mark that a message made comes after
  {
    const g = await open({ labels: BOTH }), t = g.tab(), LATE = say('out until 11:00 PM', 'yellow'), got = () => { const { groups, tab } = sentOf(g, t); return [groups[0].to, groups[0].rows, tab.rows]; };
    g.read('a', { session: 100 }, { session: at(24, 23, 0) }); g.read('b', { session: 100 }, { session: FOUR });
    const rows = { a: LATE, b: OUT }; assert.deepStrictEqual(got(), ['a', rows, rows]);
    g.host.refused('a', { ...five, ends: at(24, 23, 0) }); assert.deepStrictEqual(got(), ['b', rows, rows]);
  }

  // ---- an effort picked under the group's row, from the models of the account shown there. Where the tab lands on
  // another, whose own list is still to come, it counts as one kept from before; on the one shown it is of its
  // list
  for (const [shown, is] of [['a', 'xhigh'], ['b', ''], [undefined, 'xhigh']]) {
    const { g, go } = await fromCodex(), { perch } = g.m; g.mark('a', 'five_hour', FOUR);
    perch.profileCatalogs.delete('b'); perch.loadClaudeCatalog = () => new Promise(() => {});   // b's list never comes
    assert.deepStrictEqual(await go({ profile: shown, group: 'personal', model: 'claude-opus-4-6', effort: 'xhigh' }), ['b', false, 'claude-opus-4-6', is], `shown ${shown}`);
  }

  // ---- the groups changed in the footer's list: each message does what its row says, and the page that asked is told
  const told = (g, type) => g.v.got.filter((m) => m.type === type).pop(), ids = (g) => g.m.perch.orderedProfiles().map((p) => p.id);
  const ask = (g, msg, type) => { const n = g.v.got.length; g.v.fire(msg); const all = g.v.got.slice(n); assert.deepStrictEqual(all.filter((m) => m.type === type).length, 1, type); return all; };
  /** The error the page gets for `msg` while the file it changes can't be written. */
  const refusedWrite = (g, msg, type) => {
    const real = fs.renameSync; fs.renameSync = () => { throw new Error('no space left on device.'); };
    try { ask(g, msg, type); } finally { fs.renameSync = real; }
    return told(g, type).error;
  };
  // an account within its group: its accounts together where the topmost stood, in the new order, and what stands
  // outside where it was, also when they weren't next to each other
  {
    const g = await open({ labels: ALL }), order = (...list) => g.m.perch.updateProfiles((l) => ({ ...l, profiles: list.map((id) => l.profiles.find((p) => p.id === id)) }), 'a test');
    const move = (id, before) => { ask(g, { type: 'moveProfile', id, before }, 'profileMoved'); assert.deepStrictEqual(told(g, 'profileMoved'), { type: 'profileMoved', id, error: '' }); return ids(g).join(' '); };
    order('a', 'p-chatgpt', 'b', 'c'); assert.strictEqual(move('c', 'b'), 'a c b p-chatgpt');
    order('p-chatgpt', 'a', 'b', 'c'); assert.strictEqual(move('a', null), 'p-chatgpt b c a'); assert.strictEqual(move('a', 'b'), 'p-chatgpt a b c');
    // … and the page has it by the time it is answered
    { const all = ask(g, { type: 'moveProfile', id: 'b', before: 'a' }, 'profileMoved'); assert.deepStrictEqual(all.map((m) => m.type).filter((x) => x === 'tabs' || x === 'profileMoved').slice(-2), ['tabs', 'profileMoved']); assert.deepStrictEqual(g.v.lastTabs().groups[0].ids, ['b', 'a', 'c']); }
    // before one that isn't in its group (any more), or itself: nothing moves, and that is no error
    order('p-chatgpt', 'a', 'b', 'c'); assert.strictEqual(move('a', 'p-chatgpt'), 'p-chatgpt a b c'); assert.strictEqual(move('a', 'a'), 'p-chatgpt a b c'); assert.strictEqual(move('a', 'gone'), 'p-chatgpt a b c');
    g.host.setLabel('c', ''); assert.strictEqual(move('a', 'c'), 'p-chatgpt a b c');
    // one in no group goes where it is put, before the group too
    assert.strictEqual(move('c', 'a'), 'p-chatgpt c a b'); assert.strictEqual(move('c', null), 'p-chatgpt a b c');
    assert.strictEqual(refusedWrite(g, { type: 'moveProfile', id: 'b', before: 'a' }, 'profileMoved'), 'The order could not be saved: no space left on device.');
  }
  // the group, before a profile or last
  {
    const g = await open({ labels: BOTH }), move = (key, before) => { ask(g, { type: 'moveGroup', key, before }, 'profileMoved'); return [told(g, 'profileMoved'), ids(g).join(' ')]; }, ok = { type: 'profileMoved', key: 'personal', error: '' };
    assert.deepStrictEqual(move('personal', 'p-chatgpt'), [ok, 'c a b p-chatgpt']); assert.deepStrictEqual(move('personal', null), [ok, 'c p-chatgpt a b']); assert.deepStrictEqual(move('personal', 'c'), [ok, 'a b c p-chatgpt']);
    assert.deepStrictEqual(move('personal', 'gone'), [{ ...ok, error: 'That profile is no longer listed.' }, 'a b c p-chatgpt']); assert.deepStrictEqual(move('nope', null)[0], { type: 'profileMoved', key: 'nope', error: 'No such group.' });
    assert.strictEqual(refusedWrite(g, { type: 'moveGroup', key: 'personal', before: null }, 'profileMoved'), 'The order could not be saved: no space left on device.');
  }
  // renamed: the tabs have it, under its new key, before the answer
  {
    const g = await open({ labels: { ...BOTH, c: 'work' } }), rename = (key, name) => { const all = ask(g, { type: 'renameGroup', key, name }, 'groupRenamed'); return [told(g, 'groupRenamed'), all.map((m) => m.type).indexOf('tabs') < all.length - 1, g.host.groups().map((x) => [x.key, x.name])]; };
    assert.deepStrictEqual(rename('personal', 'Mine'), [{ type: 'groupRenamed', key: 'personal', error: '' }, true, [['mine', 'Mine']]]); assert.deepStrictEqual(g.v.lastTabs().groups.map((x) => x.name), ['Mine']);
    for (const [name, error] of [['Work', 'Another group is named Work.'], ['', 'Give the group a name.'], [undefined, 'Give the group a name.']]) assert.deepStrictEqual(rename('mine', name)[0], { type: 'groupRenamed', key: 'mine', error });
    assert.strictEqual(rename('personal', 'x')[0].error, 'No such group.');
    assert.strictEqual(refusedWrite(g, { type: 'renameGroup', key: 'mine', name: 'x' }, 'groupRenamed'), 'The name could not be saved: no space left on device.'); assert.deepStrictEqual(g.host.groups().map((x) => x.name), ['Mine']);
  }
  // made, in the order ticked
  {
    const g = await open({ labels: { c: 'work' } }), make = (msg) => { ask(g, { type: 'newGroup', ...msg }, 'groupMade'); return told(g, 'groupMade').error; };
    assert.strictEqual(make({ name: 'Work', ids: ['b', 'a'] }), 'Another group is named Work.'); assert.strictEqual(make({ name: 'mine', ids: ['a'] }), 'Tick two accounts or more.'); assert.strictEqual(make({ name: 'mine' }), 'Tick two accounts or more.');
    assert.strictEqual(make({ name: 'mine', ids: ['a', 'p-chatgpt'] }), 'That profile is no longer listed.'); assert.deepStrictEqual(g.host.groups(), []);
    assert.strictEqual(refusedWrite(g, { type: 'newGroup', name: 'mine', ids: ['b', 'a'] }, 'groupMade'), 'The group could not be saved: no space left on device.');
    const all = ask(g, { type: 'newGroup', name: 'mine', ids: ['c', 'a'], due: ['a', 'b'] }, 'groupMade'), last = () => g.v.lastTabs().groups.map((x) => [x.name, x.ids, x.due]);
    assert.deepStrictEqual([all[all.length - 1], ids(g), last()], [{ type: 'groupMade', error: '' }, ['c', 'a', 'b', 'p-chatgpt'], [['mine', ['c', 'a'], ['a']]]]);
    // … with Due date on for those of them it says, and nothing kept of one that wasn't ticked; none where it says none
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(g.labelsFile, 'utf8')).due, { a: true });
    for (const due of ['ab', undefined]) { assert.strictEqual(make({ name: 'more', ids: ['b', 'a'], due }), ''); assert.deepStrictEqual(last(), [['more', ['b', 'a'], []]]); }
    // labels that can't be read: why it can't be made
    fs.writeFileSync(g.labelsFile, '{'); assert.match(make({ name: 'other', ids: ['a', 'b'] }), /^The group could not be saved: .*can't be read, or isn't this version's; it is left as it is\.$/);
  }

  // ---- a tab follows a group by a pick in that tab and by nothing else: the group's other accounts may lack an access
  // that its work needs (Sean, 2026-12-28)
  const goTo = (g, x, id) => g.v.fire({ type: 'setProfile', sid: x.id, id });
  /** Each tab's account, and `alone` where it is set to that one of a group. */
  const are = (...tabs) => tabs.map((x) => x.profile + (x.alone ? ' alone' : '')).join(', ');
  // New group… is one in the tab it is made in. Every other stays where it is, in another window too, message after
  // message and at its limit
  {
    const g = await open(), two = await open({ beside: g }), [t, u, v, w] = [g.tab(), g.tab(), g.tab(), g.tab()], far = two.tab();
    for (const [x, id] of [[t, 'b'], [u, 'b'], [v, 'a'], [w, 'c']]) { goTo(g, x, id); await g.say(x, 'one'); }
    goTo(two, far, 'b'); await two.say(far, 'one');
    const all = ask(g, { type: 'newGroup', sid: t.id, name: ' My  own ', ids: ['a', 'b'] }, 'groupMade'), shown = all.filter((m) => m.type === 'tabs').pop();
    assert.deepStrictEqual([are(t, u, v, w), all.pop()], ['b, b alone, a alone, c', { type: 'groupMade', error: '' }]);
    assert.deepStrictEqual(shown.tabs.map((x) => x.group && x.group.alone), [false, true, true, null], 'the page has it by the time it is answered');
    await until(() => two.host.groups().length); assert.deepStrictEqual([are(far), two.v.lastTabs().tabs.map((x) => x.group.alone)], ['b alone', [true]], "the other window's page has it too");
    for (const x of [t, u, v, w]) await g.say(x, 'two');
    await two.say(far, 'two'); assert.strictEqual(are(t, u, v, w, far), 'a, b alone, a alone, c, b alone');
    g.mark('b', 'five_hour', FOUR); await g.say(u, 'three'); assert.deepStrictEqual([g.runs(u), g.lines(u)], [[['b', ['one', 'two', 'three']]], []]);
    assert.deepStrictEqual(g.m.memento._dump()['perch.sessions.v1'].sessions.map((s) => !!s.alone), [false, true, true, false], 'and that is saved');
    // picked there, it follows as well
    g.v.fire({ type: 'setProfile', sid: u.id, group: 'my own' }); await g.say(u, 'four'); assert.strictEqual(are(u, v), 'a, a alone');
  }
  // … one that is in a turn just then, too. One that waited in the group its account was in waits no more, also where
  // the new one is made in it: its message is back in the box, and goes to no account of the new group
  {
    const g = await open(), [t, u] = [g.tab(), g.tab()]; await g.say(u, 'hold on');
    ask(g, { type: 'newGroup', sid: t.id, name: 'mine', ids: ['a', 'b'] }, 'groupMade'); assert.deepStrictEqual([u.busy, are(t, u)], [true, 'a, a alone']);
  }
  for (const [madeIn, is] of [[1, 'a alone, c'], [0, 'a, c alone']]) {
    const g = await open({ labels: BOTH }), tabs = [g.tab(), g.tab()], [t, u] = tabs; goTo(g, u, 'c');
    g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'one'); assert.strictEqual(t.onward.state, 'waiting');
    ask(g, { type: 'newGroup', sid: tabs[madeIn].id, name: 'mine', ids: ['a', 'c'] }, 'groupMade'); await until(() => !t.onward.view());
    assert.deepStrictEqual([are(t, u), g.runs(t), g.box(t)], [is, [], 'one'], is);
  }
  // made in a tab that is on none of its accounts, or on Codex, or by a page with no tab: none follows. Nor does the
  // tab when it can't be saved
  {
    const g = await open(), [t, u, x] = [g.tab(), g.tab(), g.m.perch.addSession('codex', { profile: 'p-chatgpt' })], make = (sid) => ask(g, { type: 'newGroup', sid, name: 'mine', ids: ['a', 'b'] }, 'groupMade');
    goTo(g, u, 'c'); assert.strictEqual(refusedWrite(g, { type: 'newGroup', sid: t.id, name: 'mine', ids: ['a', 'b'] }, 'groupMade'), 'The group could not be saved: no space left on device.'); assert.strictEqual(are(t, u), 'a, c');
    for (const sid of [u.id, x.id, 'gone', undefined]) { make(sid); assert.deepStrictEqual([are(t, u, x), g.host.groups().length], ['a alone, c, p-chatgpt', 1], String(sid)); g.host.remove('mine'); }
    // the same group made once more, in a tab set to one of its accounts
    make(u.id); assert.strictEqual(are(t), 'a alone'); make(t.id); assert.strictEqual(are(t), 'a');
  }
  // an account added from a tab's footer with a group's label, which makes the group here: that tab goes to it, and
  // follows; the one on the other account doesn't
  {
    const g = await open({ labels: { a: 'personal' } }), [t, u] = [g.tab(), g.tab()]; g.m.perch.profileSignIn = async () => true;
    goTo(g, u, 'c'); for (const x of [t, u]) await g.say(x, 'one');
    await g.panel.add({ name: 'fourth@example.com', way: 'signIn', label: 'personal', from: u.id }); await until(() => u.profile !== 'c');
    assert.deepStrictEqual([are(t), u.profile, u.alone], ['a alone', g.newest(), false]);
  }
  // however an account comes into a group, its tabs are set to it: here, in a window that was closed meanwhile, and for
  // a tab that was on Codex. A group with another name but the same accounts is the same group, and one that an account
  // joins is, too
  const label = (id, text) => (g) => g.panel.edit(id, { name: NAMES[id], label: text });
  for (const [labels, change, is] of [
    [{}, (g) => g.host.make({ name: 'personal', ids: ['a', 'b'] }), 'a alone, b alone, c'],
    [{ a: 'personal' }, label('b', 'personal'), 'a alone, b alone, c'],
    [BOTH, label('c', 'personal'), 'a, b, c alone'],
    [BOTH, (g) => g.host.rename('personal', 'Mine'), 'a, b, c'],
    [BOTH, (g) => g.host.make({ name: 'Mine', ids: ['b', 'a'] }), 'a, b, c'],
    [BOTH, (g) => g.host.make({ name: 'Mine', ids: ['a', 'c'] }), 'a alone, b, c alone'],
    [BOTH, (g) => g.host.make({ name: 'Mine', ids: ['a', 'b', 'c'] }), 'a alone, b alone, c alone'],
    [BOTH, (g) => g.host.make({ name: 'Personal', ids: ['c', 'b', 'a'] }), 'a, b, c alone'],
    [{ ...BOTH, c: 'work' }, label('b', 'work'), 'a, b alone, c alone'],
    [BOTH, (g) => g.host.move('personal', null), 'a, b, c'],
  ]) {
    const say = `${JSON.stringify(labels)} ${change}`, three = (g) => ['a', 'b', 'c'].map((id) => { const x = g.tab(); x.setProfile(id); return x; });
    const g = await open({ labels }), tabs = three(g); assert.strictEqual(are(...tabs), 'a, b, c', say); await change(g); assert.strictEqual(are(...tabs), is, say);
    const h = await open({ labels }), were = three(h), two = await open({ beside: h }); h.m.perch.persist(); h.m.perch.dispose(); await change(two); const back = await h.reload();
    assert.strictEqual(are(...were.map((x) => back.same(x))), is, `closed: ${say}`);
    const k = await open({ labels }), away = three(k); for (const x of away) await switchTo(k, x, 'codex', 'p-chatgpt');
    await change(k); for (const x of away) await switchTo(k, x, 'claude'); assert.strictEqual(are(...away), is, `on Codex: ${say}`);
  }
  // undone and made again, it is picked again in each tab. While the labels can't be read nothing is changed, and what
  // was known before still counts after a restart
  {
    const g = await open({ labels: BOTH }), t = g.tab(), u = g.tab(); goTo(g, u, 'c'); g.host.remove('personal'); g.host.make({ name: 'personal', ids: ['a', 'b'] }); assert.strictEqual(are(t, u), 'a alone, c');
    g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' }); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); g.m.perch.persist(); assert.deepStrictEqual([are(t, u), g.host.groups()], ['a, c', []]);
    const back = await g.reload(), [x, y] = [t, u].map((s) => back.same(s)); assert.strictEqual(are(x, y), 'a, c');
    assert.strictEqual('perch.sessions.v1' in (await open({ labels: BOTH })).m.memento._dump(), false, 'a window with no tab saves none');
    fs.writeFileSync(g.labelsFile, JSON.stringify({ version: 1, labels: ALL, due: {} })); back.host.readLabels(); assert.strictEqual(are(x, y), 'a, c alone');
  }
  // the tabs of a version that didn't save its groups are as they were: on a group's account they follow it
  {
    const g = await open({ labels: BOTH }), t = g.tab(), u = g.tab(); goTo(g, u, 'b'); g.m.perch.persist();
    const state = g.m.memento._dump(); delete state['perch.sessions.v1'].groups; const old = install(state, { globals: g.m.globalState._dump() }); old.perch.start();
    assert.strictEqual(are(...[t, u].map((x) => old.perch.get(x.id))), 'a, b alone'); assert.deepStrictEqual(old.memento._dump()['perch.sessions.v1'].groups, [{ key: 'personal', ids: ['a', 'b'] }], 'from now on it is known');
  }
  // an account's Due date: the tabs have it, and the order it makes, before the answer
  {
    const g = await open({ labels: BOTH }), set = (msg) => { const all = ask(g, { type: 'profileDue', ...msg }, 'profileDue'); return [told(g, 'profileDue'), all.map((m) => m.type).indexOf('tabs') < all.length - 1, g.host.groups().map((x) => [x.due, x.ids.join('')])]; };
    g.read('a', { weekly_all: 5 }, { weekly_all: MONDAY }); g.read('b', { weekly_all: 5 }, { weekly_all: at(25, 9, 0) });
    assert.deepStrictEqual(set({ id: 'b', on: true }), [{ type: 'profileDue', id: 'b', error: '' }, true, [[['b'], 'ab']]]); assert.deepStrictEqual(g.v.lastTabs().groups[0].due, ['b']);
    assert.deepStrictEqual(set({ id: 'a', on: true })[2], [[['a', 'b'], 'ba']]); assert.deepStrictEqual(set({ id: 'b', on: false })[2], [[['a'], 'ab']]);
    for (const [msg, error] of [[{ id: 'c', on: true }, 'No such group.'], [{ id: 'gone', on: true }, 'That profile is no longer listed.'], [{ on: true }, 'That profile is no longer listed.']]) assert.deepStrictEqual(set(msg)[0], { type: 'profileDue', id: msg.id || '', error });
    assert.deepStrictEqual(set({ id: 'b' })[2], [[['a'], 'ab']], 'on only when it says so');
    assert.strictEqual(refusedWrite(g, { type: 'profileDue', id: 'b', on: true }, 'profileDue'), 'Due date could not be saved: no space left on device.'); assert.deepStrictEqual(g.host.groups()[0].due, ['a']);
    assert.strictEqual(traced(g, /profile groups: Due date of c: nothing changed: No such group\./), 1);
  }
  // asked from an editor tab: that page is answered, not the sidebar
  {
    const g = await open({ labels: BOTH }), { perch, ui } = g.m; perch.addSession('claude', { location: 'editor' }); const page = ui.panels[ui.panels.length - 1]; page.fire({ type: 'ready' }); const n = g.v.got.length;
    page.fire({ type: 'moveGroup', key: 'personal', before: null }); page.fire({ type: 'renameGroup', key: 'personal', name: 'x' }); page.fire({ type: 'profileDue', id: 'a', on: true }); page.fire({ type: 'newGroup', name: 'y', ids: ['a', 'c'] });
    const answers = (got) => got.map((m) => m.type).filter((x) => ['profileMoved', 'groupRenamed', 'profileDue', 'groupMade'].includes(x)); assert.deepStrictEqual([answers(page.got), answers(g.v.got.slice(n))], [['profileMoved', 'groupRenamed', 'profileDue', 'groupMade'], []]);
  }

  // ---- a tab that waits: its own page is told with the tabs, and the Sessions list by the row's key, each time that
  // changes, for which nothing is read
  {
    const g = await open({ labels: BOTH }), t = g.tab(), { store } = g.m; await g.say(t, 'one'); const a = g.agent(t);
    a.emit({ kind: 'session', id: 's-1' }); a.finish(); await until(() => !t.busy); assert.strictEqual(t.agentSessionId, 's-1');
    store.sessions = [{ kind: 'claude', id: 's-1', title: 'one', updatedAt: 0 }, { kind: 'claude', id: 's-2', title: 'two', updatedAt: 0 }, { kind: 'codex', id: 's-1', title: 'three', updatedAt: 0 }];
    const refresh = async () => { const n = g.v.got.length; g.v.fire({ type: 'pastRefresh' }); await until(() => g.v.got.slice(n).some((m) => m.type === 'past')); return g.v.past().waits; };
    assert.deepStrictEqual([await refresh(), g.v.lastTabs().tabs[0].waiting], [{}, null]);
    const n = g.v.got.length, lists = store.lists.length, all = () => g.v.got.slice(n).filter((m) => m.type === 'waits').map((m) => m.waits), KEY = 'claude:s-1';
    g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); assert.deepStrictEqual(all(), []);
    await g.say(t, 'two'); assert.deepStrictEqual([all(), g.v.lastTabs().tabs[0].waiting], [[{ [KEY]: 'waits until 4:00 PM' }], { text: 'waits until 4:00 PM', offered: false }]);
    g.m.perch.sendTabs(); g.m.perch.sendTabs(); assert.strictEqual(all().length, 1, 'only as it changes');
    // over: none
    g.host.signedIn('b'); await until(() => !t.onward.view()); assert.deepStrictEqual([all().pop(), g.v.lastTabs().tabs[0].waiting], [{}, null]);
    assert.deepStrictEqual([store.lists.length - lists, g.v.got.slice(n).filter((m) => m.type === 'past').length], [0, 0], 'no list is read for it');
  }
  for (const change of [true, false]) {
    const g = await open({ labels: BOTH }), t = g.tab(), { store } = g.m; await g.say(t, 'one'); const a = g.agent(t); a.emit({ kind: 'session', id: 's-1' }); a.finish(); await until(() => !t.busy);
    store.sessions = [{ kind: 'claude', id: 's-1', title: 'one', updatedAt: 0 }]; g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two');
    // the list read while it waits has it, and a wait that changes is told anew; the tab closed, it goes. So too where
    // only the list has said it
    const waits = () => g.v.got.filter((m) => m.type === 'waits' || m.type === 'past').pop().waits, read = async () => { const n = g.v.got.length; g.v.fire({ type: 'pastRefresh' }); await until(() => g.v.got.slice(n).some((m) => m.type === 'past')); };
    await read(); assert.deepStrictEqual(waits(), { 'claude:s-1': 'waits until 4:00 PM' });
    if (change) { g.signOut('a'); g.host.changed(); await until(() => waits()['claude:s-1'] !== 'waits until 4:00 PM'); assert.strictEqual(waits()['claude:s-1'], 'waits until Monday 9:00 PM'); }
    g.v.fire({ type: 'close', sid: t.id }); await until(() => !Object.keys(waits()).length); assert.deepStrictEqual(waits(), {});
  }

  // ---- the Label box of Add a Profile and Change… (the panel's page: connectClaude.test.js)
  // changed: an account joins a group where it is in the list, and leaves one with the tabs on it left there
  {
    const g = await open({ labels: BOTH }), t = g.tab();
    await g.panel.edit('c', { name: 'third@example.com', label: ' Personal ' }); assert.deepStrictEqual(g.host.groups()[0].ids, ['a', 'b', 'c'], 'it joins where it is in the list');
    await g.panel.edit('a', { name: 'first@example.com', label: '' }); assert.deepStrictEqual([g.host.groups()[0].ids, t.profile], [['b', 'c'], 'a'], 'the tabs on it stay');
    await g.panel.add({ name: 'fourth@example.com', way: 'signIn', label: 'x'.repeat(41) }); assert.strictEqual(g.labels()[g.newest()].length, 40);
    assert.strictEqual(g.m.ui.terminals.length, 1, 'its sign-in opened');
  }
  // the form is told each profile's label, and none for one that can't have one; after a Save, the label as it was kept
  {
    const g = await open({ labels: BOTH }), { perch, ui } = g.m;
    const told = () => ui.panels[ui.panels.length - 1].got.filter((x) => x.type === 'state').pop().state.add;
    const form = (o) => { perch.addProfile(o); ui.panels[ui.panels.length - 1].fire({ type: 'ready' }); return told(); };
    assert.deepStrictEqual([form({ edit: 'a' }).edit.label, form({ edit: 'c' }).edit.label, 'label' in form({ edit: 'a' })], ['personal', '', false]);
    assert.strictEqual('label' in form({ edit: 'p-chatgpt' }).edit, false, 'no ChatGPT sign-in has one');
    assert.strictEqual(form({}).label, '', 'Add a Profile');
    await g.panel.edit('c', { name: 'third@example.com', label: '  two   words ' });
    assert.deepStrictEqual([told().edit.label, g.labels().c], ['two words', 'two words']);
    // a message with no label, as an older page's, keeps it; so does a label sent for a profile that can't have one
    assert.strictEqual((await g.panel.edit('a', { name: 'First' })).text, 'Saved First.'); assert.strictEqual(g.labels().a, 'personal');
    assert.strictEqual((await g.panel.edit('p-chatgpt', { name: 'codex', label: 'work' })).text, 'Saved codex.'); assert.deepStrictEqual(g.labels(), { ...BOTH, c: 'two words' });
    // a label the user typed is held against the file as it is now: one written elsewhere a moment ago is saved over
    fs.writeFileSync(g.labelsFile, JSON.stringify({ version: 1, labels: { ...BOTH, c: 'work' } }));
    await g.panel.edit('c', { name: 'third@example.com', label: 'two words' }); assert.strictEqual(g.labels().c, 'two words');
  }
  // the form left open while the group is renamed elsewhere: a Save of a new name leaves the label. The page is the
  // panel's own, told what the panel told it, and its post goes back to the panel
  {
    const g = await open({ labels: BOTH }), { perch, ui } = g.m, posted = [];
    perch.addProfile({ edit: 'a' });
    const panel = ui.panels[ui.panels.length - 1]; panel.fire({ type: 'ready' });
    const html = getConnectClaudeHtml({ nonce: 'n', cspSource: 'x' }).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
    const { window: w } = new JSDOM(html, { runScripts: 'dangerously', beforeParse(x) { x.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) }); } });
    w.dispatchEvent(new w.MessageEvent('message', { data: panel.got.filter((x) => x.type === 'state').pop() }));
    assert.strictEqual(g.host.rename('personal', 'mine'), null);
    w.document.getElementById('addName').value = 'First'; w.document.getElementById('addLineBtn').click();
    panel.fire(posted.pop()); await until(() => panel.got.some((x) => x.type === 'added'));
    assert.deepStrictEqual([perch.profileOf('a').name, g.labels(), g.host.groups().map((x) => x.name)], ['First', { a: 'mine', b: 'mine' }, ['mine']]);
  }
  // a group made again through the box starts with no Due date of an earlier one's; a label that joins a group leaves
  // them
  {
    const g = await open({ labels: BOTH, due: ['a', 'b'] }), label = (id, text) => g.panel.edit(id, { name: NAMES[id], label: text });
    await label('c', 'personal'); assert.deepStrictEqual(g.host.groups().map((x) => [x.due, x.ids.length]), [[['a', 'b'], 3]], 'joined');
    for (const id of ['b', 'c']) await label(id, '');   // a keeps its label, and its Due date with it
    await label('b', 'personal');
    assert.deepStrictEqual(g.host.groups().map((x) => [x.due, x.ids]), [[[], ['a', 'b']]]);
  }
  // the list comes first: a change it can't take keeps no label
  {
    const g = await open({ labels: BOTH }), { perch } = g.m, { updateProfiles } = perch;
    perch.updateProfiles = () => false; perch.profilesError = 'no space left on device.';
    assert.strictEqual((await g.panel.edit('c', { name: 'third@example.com', label: 'work' })).text, 'third@example.com could not be saved: no space left on device.');
    perch.updateProfiles = updateProfiles; assert.deepStrictEqual(g.labels(), BOTH);
  }
  // a labels file that can't be read: it is left as it is; a Save that doesn't change the label says nothing of it
  {
    const g = await open({ labels: BOTH }), why = `${g.labelsFile} can't be read, or isn't this version's; it is left as it is`;
    fs.writeFileSync(g.labelsFile, '{');
    assert.strictEqual((await g.panel.edit('a', { name: 'First', label: '' })).text, 'Saved First.');
    assert.strictEqual((await g.panel.edit('a', { name: 'First', label: 'work' })).text, `Saved First, but its label could not be kept: ${why}.`);
    assert.strictEqual(traced(g, /profiles: a: its label could not be kept/), 1);
    // with the icon's failure too, one after the other
    const { keepProfileIcon } = g.m.perch; g.m.perch.keepProfileIcon = () => 'no room';
    assert.strictEqual((await g.panel.edit('a', { name: 'First', label: 'work', icon: 'cube' })).text, `Saved First, but its icon could not be kept: no room. Its label could not be kept: ${why}.`);
    g.m.perch.keepProfileIcon = keepProfileIcon;
    // Add: the profile is there, its sign-in opened, and the panel says so behind how the sign-in stands
    const said = await g.panel.add({ name: 'fourth@example.com', way: 'signIn', label: 'work' });
    assert.strictEqual(said.text, `Added fourth@example.com. Sign in in the terminal that opened; this panel notes it when you are done. Its label could not be kept: ${why}.`);
    await until(() => g.m.ui.terminals.length);
    assert.deepStrictEqual([g.m.perch.profileOf(g.newest()).name, g.m.ui.terminals.length, fs.readFileSync(g.labelsFile, 'utf8')], ['fourth@example.com', 1, '{']);
  }
  // Add's label is kept before its sign-in opens, and a failure is said again once the sign-in has landed or not
  for (const landed of [true, false]) {
    const g = await open({ labels: BOTH }), { perch, ui } = g.m;
    let kept, over; perch.profileSignIn = (id) => { if (kept === undefined) kept = g.labels()[id]; return new Promise((r) => { over = r; }); };
    await g.panel.add({ name: 'fourth@example.com', way: 'signIn', label: 'work' }); assert.strictEqual(kept, 'work');
    fs.writeFileSync(g.labelsFile, '{');
    const said = await g.panel.add({ name: 'fifth@example.com', way: 'signIn', label: 'work' }), more = / Its label could not be kept: .* it is left as it is\.$/;
    assert.match(said.text, more);
    const page = ui.panels[ui.panels.length - 1], n = page.got.length, after = () => page.got.slice(n).find((x) => x.type === 'added' || x.type === 'verdict');
    over(landed); await until(after);
    assert.match(after().text, landed ? /^fifth@example\.com is signed in\. / : /so fifth@example\.com stays signed out\. /); assert.match(after().text, more);
  }
  // refused, and tried again in a private window: still said
  {
    const g = await open({ labels: BOTH }), { perch, ui } = g.m;
    perch.profileSignIn = async () => false; perch.signInVerdict = () => 'Refused.'; perch.signInUnconfirmed = () => false; perch.meter.privateOffered = async () => true;
    fs.writeFileSync(g.labelsFile, '{');
    await g.panel.add({ name: 'fourth@example.com', way: 'signIn', label: 'work' });
    const page = ui.panels[ui.panels.length - 1], refusal = () => page.got.find((x) => x.type === 'verdict' && x.privateRetry);
    await until(refusal); assert.match(refusal().text, /^Refused\. Its label could not be kept: /);
    perch.profileSignIn = async () => true;
    const n = page.got.length, added = () => page.got.slice(n).find((x) => x.type === 'added');
    page.fire({ type: 'privateSignIn', id: g.newest() }); await until(added);
    assert.match(added().text, /^fourth@example\.com is signed in\. Its label could not be kept: /);
  }
  // Use This Login takes a label too
  {
    const g = await open({ labels: BOTH }), home = g.m.home;
    fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'made-up-d' } }));
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'fourth@example.com', accountUuid: 'account-d', organizationUuid: 'org-d' } }));
    const said = await g.panel.add({ name: 'fourth@example.com', way: 'signIn', useLogin: true, label: 'personal' });
    assert.strictEqual(said.text, 'Added fourth@example.com, signed in as fourth@example.com.');
    assert.deepStrictEqual([g.labels()[g.newest()], g.host.groups()[0].ids], ['personal', ['a', 'b', g.newest()]]);
  }

  // ---- the Connections page's answer (perch.connectionState): the groups, and what their accounts' rows say of use
  const answer = (g) => g.m.commands['perch.connectionState']();
  const rowOf = async (g, id) => (await answer(g)).rows.find((r) => r.id === 'profile:' + id);
  const useOf = async (g, id) => (await rowOf(g, id)).use;
  const out = (words) => ({ text: words, tone: 'yellow' }), used = (words) => ({ text: words, tone: 'green' });
  /** Account `id`'s usage ask ended with no login there, which its row says as signed out. */
  const noLogin = (g, id) => {
    const folder = folderOf(g, id);
    Share.write(Share.fileFor(Share.usageDir({}, g.m.home), folder), { folder, limits: null, error: 'no-credentials', fetchedAt: 0, askedAt: g.now(), answeredAt: g.now(), backoffMs: 0, backoffUntil: 8.64e15 });
    g.m.perch.meter.readings.delete(folder); g.m.perch.meter.readingOf(folder);
  };
  {
    const g = await open({ labels: ALL });
    assert.deepStrictEqual((await answer(g)).groups, [{ key: 'personal', name: 'personal', ids: ['profile:a', 'profile:b', 'profile:c'] }]);
    g.read('a', { session: 10 }); g.read('b', { session: 10 }); g.read('c', { session: 10 });
    assert.deepStrictEqual([(await rowOf(g, 'a')).state, await useOf(g, 'a'), await useOf(g, 'b')], ['connected', undefined, undefined], 'used by none');
    // the tabs on an account, following the group or set to it; a Codex tab is on none
    const t = g.tab();
    assert.deepStrictEqual(await useOf(g, t.profile), used('in use by 1 tab'));
    const u = g.tab(); u.alone = true;
    assert.deepStrictEqual([await useOf(g, 'a'), await useOf(g, 'b')], [used('in use by 2 tabs'), undefined]);
    const x = g.tab(); await switchTo(g, x, 'codex');
    assert.deepStrictEqual(await useOf(g, 'a'), used('in use by 2 tabs'));
    // what keeps it from being used comes before who uses it: out by the marks for the whole account, then by those for
    // one model, the one that ends last, and never that a model is missing
    g.mark('a', 'five_hour', FOUR);
    assert.deepStrictEqual(await useOf(g, 'a'), out('out until 4:00 PM'));
    g.mark('b', 'seven_day_opus', MONDAY);
    assert.deepStrictEqual(await useOf(g, 'b'), out('Opus out until Monday 9:00 PM'));
    g.mark('b', 'seven_day_sonnet', at(25, 8, 0));
    assert.deepStrictEqual(await useOf(g, 'b'), out('Opus out until Monday 9:00 PM'), 'of one model each, the last to end');
    g.mark('b', 'five_hour', FOUR);
    assert.deepStrictEqual(await useOf(g, 'b'), out('out until 4:00 PM'), 'the whole account before one model');
    g.host.refused('c', noModel, { model: 'claude-opus-5-6' });
    assert.deepStrictEqual(await useOf(g, 'c'), undefined);
    g.mark('c', 'seven_day_sonnet', at(25, 8, 0));
    assert.deepStrictEqual(await useOf(g, 'c'), out('Sonnet out until Friday 8:00 AM'), 'a missing model has no time to say');
    g.host.refused('c', refusedFor('account_on_hold'));
    assert.deepStrictEqual(await useOf(g, 'c'), out('refused'));
  }
  {
    // the list's order, whichever is used first; each account's row says whether its Due date is on, and when its week
    // resets
    const g = await open({ labels: ALL, due: ['b', 'c'] });
    g.read('a', { weekly_all: 10 }, { weekly_all: at(30, 9, 0) }); g.read('c', { weekly_all: 10 }, { weekly_all: at(26, 9, 0) });
    const got = await answer(g);
    assert.deepStrictEqual([g.host.groups()[0].ids, got.groups[0].ids, got.rows.map((r) => [r.id, r.due])], [['a', 'c', 'b'], ['profile:a', 'profile:b', 'profile:c'],
      [['profile:a', { on: false, resets: 'Wed 9 AM' }], ['profile:b', { on: true, resets: '' }], ['profile:c', { on: true, resets: 'Sat 9 AM' }], ['profile:p-chatgpt', undefined]]]);
  }
  {
    // signed out, by the row itself: nothing but that; by a mark, or by a login gone that the row doesn't say yet: said
    const g = await open({ labels: BOTH }), t = g.tab();
    noLogin(g, 'a'); g.signOut('a');
    assert.deepStrictEqual([(await rowOf(g, 'a')).state, await useOf(g, 'a')], ['signedOut', undefined]);
    g.host.refused('b', refusedFor('authentication_failed'));
    assert.deepStrictEqual([(await rowOf(g, 'b')).state, await useOf(g, 'b')], ['unchecked', out('signed out')]);
    g.signIn('b'); g.signOut('b'); g.m.perch.sendTabs();
    assert.deepStrictEqual([(await rowOf(g, 'b')).state, await useOf(g, 'b')], ['unchecked', out('signed out')]);
    // out and signed out: nothing on the row that says so itself
    g.signIn('a'); g.mark('a', 'five_hour', FOUR); noLogin(g, 'a');
    assert.deepStrictEqual([(await rowOf(g, 'a')).state, await useOf(g, 'a'), t.profile], ['signedOut', undefined, 'a']);
  }
  {
    // no profile outside the groups has one, though tabs are on it
    const g = await open({ labels: { b: 'personal', c: 'personal' } }), t = g.tab();
    t.setProfile('a'); g.mark('a', 'five_hour', FOUR);
    assert.deepStrictEqual([t.profile, (await answer(g)).rows.filter((r) => 'use' in r)], ['a', []]);
    assert.deepStrictEqual((await answer(await open({}))).groups, []);
  }
  {
    // each group's accounts say theirs
    const g = await open({ labels: { a: 'personal', b: 'personal', c: 'work', d: 'work' } });
    const fourth = { name: 'fourth@example.com', vendor: 'claude', way: 'signIn', folder: '~/fourth' };
    assert.ok(g.m.perch.updateProfiles((l) => P.addProfile(l, fourth, { id: 'd' }).list, 'a test'));
    for (const id of ['b', 'c']) g.mark(id, 'five_hour', FOUR);
    assert.deepStrictEqual([(await answer(g)).groups.map((x) => x.ids), await useOf(g, 'b'), await useOf(g, 'c')],
      [[['profile:a', 'profile:b'], ['profile:c', 'profile:d']], out('out until 4:00 PM'), out('out until 4:00 PM')]);
  }
  {
    // ---- the signal: once for each change of the answer, and not otherwise
    const g = await open({ labels: BOTH });
    const raised = () => g.m.ui.contexts.filter((c) => c[0] === 'perch.connection').length;
    const after = async (what) => { for (let i = 0; i < 10; i++) await flush(); const had = raised(); await what(); for (let i = 0; i < 10; i++) await flush(); return raised() - had; };
    let t;
    assert.deepStrictEqual([
      await after(() => { t = g.tab(); }),
      await after(() => g.mark('a', 'five_hour', FOUR)),
      await after(() => g.host.setLabel('c', 'personal')),
      await after(() => g.host.due('a', true)),
      await after(() => t.setProfile('b', { alone: true })),
      await after(() => g.m.commands['perch.connectionState']()),
      await after(() => g.m.perch.sendTabs()),
      await after(() => g.host.setLabel('c', '')),
      await after(() => g.mark('c', 'five_hour', FOUR)),
      await after(() => g.host.rename('personal', 'Home')),   // the group alone says it
      await after(() => g.tab().setProfile('b', { alone: true })),
      await after(() => g.v.fire({ type: 'close', sid: t.id })),   // one tab fewer on b
    ], [1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 1]);
    assert.deepStrictEqual(await useOf(g, 'b'), used('in use by 1 tab'));
  }
  {
    // ---- the page's buttons on a box (perch.groupAction): Rename asks, Remove and an account's Due date don't
    const g = await open({ labels: { ...BOTH, c: 'work' } }), { ui } = g.m;
    const run = (o) => g.m.commands['perch.groupAction'](o);
    const had = g.labels();
    const renaming = run({ action: 'rename', group: 'personal' });
    await until(() => ui.pendingInputs.length);
    const asked = ui.asked[ui.asked.length - 1];
    assert.deepStrictEqual([asked.title, asked.value, asked.prompt], ['Rename personal', 'personal', 'Its new name, the label of all its accounts. The tabs that follow it go on doing so.']);
    assert.deepStrictEqual(['Work', 'Personal', 'Home', ' '].map(asked.validateInput), ['Another group is named Work.', '', '', 'Give the group a name.']);
    ui.pendingInputs.shift()(undefined);
    await renaming;
    assert.deepStrictEqual(g.labels(), had, 'closed: nothing');
    ui.inputs.push('Home');
    await run({ action: 'rename', group: 'personal' });
    assert.deepStrictEqual([g.labels(), ui.warnings, ui.errors], [{ a: 'Home', b: 'Home', c: 'work' }, [], []]);
    // the name is judged again when it comes
    const late = run({ action: 'rename', group: 'home' });
    await until(() => ui.pendingInputs.length);
    g.host.setLabel('c', 'Acme');
    ui.pendingInputs.shift()('acme');
    await late;
    assert.deepStrictEqual(ui.warnings.splice(0), ['Perch: Home keeps its name. Another group is named acme.']);
    // gone while asked about
    const gone = run({ action: 'rename', group: 'home' });
    await until(() => ui.pendingInputs.length);
    g.host.remove('home');
    ui.pendingInputs.shift()('Elsewhere');
    await gone;
    assert.deepStrictEqual(ui.warnings.splice(0), ['Perch: Home is no longer a group.']);
    for (const o of [{ action: 'remove', group: 'home' }, { action: 'due', group: 'home', id: 'a', on: true }, { action: 'rename', group: 'home' }]) await run(o);
    assert.deepStrictEqual([ui.warnings.splice(0), ui.pendingInputs.length], [Array(3).fill('Perch: home is no longer a group.'), 0]);
    // the name the page drew is for the words alone: never for finding the group
    await run({ action: 'remove', group: 'home', name: 'Home' });
    await run({ action: 'remove', group: 'gone', name: 'work' });
    assert.deepStrictEqual([ui.warnings.splice(0), g.labels().c], [['Perch: Home is no longer a group.', 'Perch: work is no longer a group.'], 'Acme']);
    // labels that can't be read: not said to be gone, but what a write would say
    fs.writeFileSync(g.labelsFile, '{');
    const asks = ui.asked.length, cant = `${g.labelsFile} can't be read, or isn't this version's; it is left as it is.`;
    for (const o of [{ action: 'rename' }, { action: 'remove' }, { action: 'due', id: 'a', on: true }]) await run({ group: 'home', name: 'Home', ...o });
    await run({ action: 'remove', group: 'home' });
    assert.deepStrictEqual([ui.errors.splice(0), ui.warnings, ui.asked.length - asks], [[`Perch: Home could not be renamed: ${cant}`,
      `Perch: Home could not be removed: ${cant}`, `Perch: Due date in Home could not be saved: ${cant}`, `Perch: home could not be removed: ${cant}`], [], 0]);
  }
  {
    const g = await open({ labels: BOTH }), { ui } = g.m, asks = ui.asked.length;
    const run = (o) => g.m.commands['perch.groupAction'](o), due = () => g.host.groups()[0].due.join('');
    await run({ action: 'due', group: 'personal', id: 'a', on: true }); await run({ action: 'due', group: 'personal', id: 'b', on: true });
    assert.strictEqual(due(), 'ab');
    await run({ action: 'due', group: 'personal', id: 'a', on: false }); assert.strictEqual(due(), 'b');
    for (const o of [{ id: 'b' }, { id: 'b', on: 0 }, { on: false }, { id: 7, on: true }]) { await run({ action: 'due', group: 'personal', ...o }); assert.strictEqual(due(), 'b', 'not told which, or what: nothing'); }
    // an account that has left the group since
    await run({ action: 'due', group: 'personal', id: 'c', on: true });
    assert.deepStrictEqual([ui.warnings.splice(0), due(), JSON.parse(fs.readFileSync(g.labelsFile, 'utf8')).due], [['Perch: that account is no longer in personal.'], 'b', { b: true }]);
    for (const o of [{ action: 'constructor', group: 'personal' }, { group: 'personal' }, undefined]) await run(o);
    assert.deepStrictEqual([traced(g, /is no action of a group's box/), ui.warnings, ui.errors], [3, [], []]);
    // a labels file that can't be written: said, and nothing changed
    const file = fs.readFileSync(g.labelsFile, 'utf8'), rename = fs.renameSync;
    fs.renameSync = (from, to) => { if (String(to) === g.labelsFile) throw new Error('EACCES: permission denied.'); return rename(from, to); };
    try {
      await run({ action: 'due', group: 'personal', id: 'b', on: false });
      await run({ action: 'remove', group: 'personal' });
      ui.inputs.push('Home');
      await run({ action: 'rename', group: 'personal' });
    } finally { fs.renameSync = rename; }
    assert.deepStrictEqual(ui.errors.splice(0), ['Perch: Due date in personal could not be saved: EACCES: permission denied.',
      'Perch: personal could not be removed: EACCES: permission denied.', 'Perch: personal could not be renamed: EACCES: permission denied.']);
    assert.strictEqual(fs.readFileSync(g.labelsFile, 'utf8'), file);
    // the file that can't be read by the time the name comes
    const late = run({ action: 'rename', group: 'personal' });
    await until(() => ui.pendingInputs.length);
    fs.writeFileSync(g.labelsFile, '{');
    ui.pendingInputs.shift()('Home');
    await late;
    assert.deepStrictEqual([ui.errors.splice(0).map((m) => m.split(': ').slice(0, 2).join(': ')), ui.warnings], [['Perch: personal could not be renamed'], []]);
    fs.writeFileSync(g.labelsFile, file);
    await run({ action: 'remove', group: 'personal' });
    assert.deepStrictEqual([g.host.groups(), g.labels(), ui.warnings, ui.errors, ui.asked.length - asks], [[], {}, [], [], 2], 'Remove asks nothing');
    // nor while the list of profiles can't be read, as in a window that started on one it couldn't
    fs.writeFileSync(g.m.perch.profiles.file, '{');
    g.m.perch.profiles.ok = false;
    await run({ action: 'remove', group: 'personal' });
    assert.deepStrictEqual([ui.errors.splice(0).map((m) => m.split(': ').slice(0, 2).join(': ')), ui.warnings], [['Perch: personal could not be removed'], []]);
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('GROUPS HOST OK');
})().catch((e) => { console.error('GROUPS HOST FAILED:', e.stack || e.message); process.exit(1); });
