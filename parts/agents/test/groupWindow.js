'use strict';
// What the host tests of profile groups share (note 232): a window of a machine with three Claude sign-ins and a
// ChatGPT one, and in a few words what a test does there and what it looks at. Nothing is asserted here. VS Code and
// the agents are stubs.js' fakes, and no window asks for a usage reading, so nothing reaches a model or Anthropic.
//
//   const g = await open({ labels: { a: 'personal', b: 'personal' } }), t = g.tab();
//   g.mark('a', 'five_hour', at(24, 16, 0)); await g.say(t, 'hello');
//
// Each window has a clock of its own, which only the test moves: every time in a test is `at`'s or `g.now()`'s, never
// the computer's, so that it passes on any day, at any hour and in any time zone.
const fs = require('fs'), os = require('os'), path = require('path');
const { install, fakeView, flush, knobs } = require('./stubs');
const { limitModel } = require('../src/limitRefusal');
const Share = require('../src/usageShare');

/** The three accounts, by their profiles' ids: each a Claude sign-in in a folder of its own. */
const NAMES = { a: 'first@example.com', b: 'second@example.com', c: 'third@example.com' };
// every window opened here, for closeAll
const opened = [];
/**
 * Disposes of every window opened so far. What one still has to do comes late on a busy machine, and a clock it sets
 * then would be counted by a later block that holds the clocks.
 */
const closeAll = () => { for (const g of opened.splice(0)) if (!g.m.perch.closing) g.m.perch.dispose(); };
/** A moment of December 2026, in the computer's time zone, as the times in a tab's lines are. */
const at = (day, h, min) => new Date(2026, 11, day, h, min).getTime();
/** Waits until `there()`, ten seconds at most; the assertion after it says it if it never came. */
const until = async (there) => { for (let i = 0; i < 2000 && !there(); i++) await new Promise((r) => setTimeout(r, 5)); };

const HOUR = 3600000;
const NEVER = 8.64e15;   // the last moment a Date can name
const folderIn = (id, home) => path.join(home, '.config', 'agentic-works', 'profiles', id, 'claude');
// none has `made`: a Remove in a test takes the profile off the list and no more, as it would run Claude Code's own
// sign-out in a folder made for it
const PROFILES = [
  ...Object.keys(NAMES).map((id) => ({ id, name: NAMES[id], vendor: 'claude', way: 'signIn', folder: folderIn(id, '~') })),
  { id: 'p-chatgpt', name: 'codex', vendor: 'codex', way: 'chatgpt' },
];

const logIn = (id, home) => {
  fs.mkdirSync(folderIn(id, home), { recursive: true });
  fs.writeFileSync(path.join(folderIn(id, home), '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: `made-up-${id}` } }), { mode: 0o600 });
};
/**
 * A sign-in's usage reading as the windows share it, `more` its limits and times. It holds them all off, as a refusal
 * by the usage endpoint does: an answer would be dated by the computer's clock.
 */
const share = (folder, home, more) => Share.write(Share.fileFor(Share.usageDir({}, home), folder), { folder, ...more, error: null, backoffMs: 0, backoffUntil: NEVER });

// a new machine: its HOME, with a login for each account, their labels, if any, and no reading yet
function newHome(labels, due) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-group-'));
  fs.mkdirSync(path.join(home, '.claude'));
  for (const id of Object.keys(NAMES)) { logIn(id, home); share(folderIn(id, home), home); }
  share('', home);
  if (Object.keys(labels).length) fs.writeFileSync(path.join(home, '.config', 'agentic-works', 'profile-labels.json'), JSON.stringify({ version: 1, labels, due: Object.fromEntries(due.map((id) => [id, true])) }));
  return home;
}

/**
 * A window of a new machine, its accounts labelled as `labels` says ({ [id]: label }), those of `due` (ids) with Due
 * date on. With `beside`, another window: a second one on that
 * window's machine, with no tab yet, its clock starting at the first's.
 *
 * Several machines can be open at once: whatever is asked of a window here first makes its HOME the current one, as the
 * part looks its files up by HOME as it goes. What is asked of a tab itself (t.setModel, say) finds the HOME of the
 * window asked last.
 */
async function open({ labels = {}, due = [], beside } = {}) {
  return openOn({ labels, due, beside });
}
// `again`: a window that is opened again on its machine (g.reload), at `clock`, its page there or not (`drawn`)
async function openOn({ labels, due, beside, again, past, clock: starts, drawn = true }) {
  delete knobs.keepDone; delete knobs.givesBack;
  const home = beside || again ? (beside || again).m.home : newHome(labels, due);
  const here = () => { process.env.HOME = home; };
  here();
  let clock = again ? starts : beside ? beside.now() : at(24, 15, 54), m;
  // the window's start reads the clock before perch.now can be given it
  const computers = Date.now;
  Date.now = () => clock;
  try {
    if (beside) {
      const state = beside.m.memento._dump();   // it carries the machine (stubs.js), and that window's tabs
      for (const k of Object.keys(state)) delete state[k];
      m = install(state, { globals: beside.m.globalState._dump() });
    } else if (again) {
      m = install(again.m.memento._dump(), { globals: again.m.globalState._dump(), past });   // the agents' records are the machine's
    } else m = install(undefined, { profiles: PROFILES });
  } finally { Date.now = computers; }
  m.perch.now = () => clock;
  const v = fakeView();
  m.registered['perch.main'].resolveWebviewView(v.view);
  if (drawn) { v.fire({ type: 'ready' }); await until(() => m.perch.catalog.claude); }   // the models, listed as the page comes up

  // the agents each tab has had, in order: a tab itself has only its last. By the tab, not by its id, which a window
  // that is opened again gives the same tab
  const agents = new Map();
  const mine = (t) => {
    const made = [], { ensureAgent } = t;
    agents.set(t, made);
    t.ensureAgent = function (...args) { const a = ensureAgent.apply(this, args); if (!made.includes(a)) made.push(a); return a; };
    return t;
  };

  for (const t of m.perch.sessions) mine(t);   // those that came back

  // the panel, opened or turned to the form asked for (PerchView.addProfile)
  const panelFor = (o) => {
    g.m.perch.addProfile(o);
    return g.m.ui.panels.filter((x) => x.viewType === 'perch.connectClaude' && !x.disposed).pop();
  };
  // the form's `msg` posted: what the panel says of it, once it has
  const saved = async (panel, msg) => {
    const n = panel.got.length, said = () => panel.got.slice(n).find((x) => x.type === 'added' || x.type === 'verdict');
    panel.fire({ type: 'addProfile', ...msg });
    await until(said);
    return said();
  };

  const g = {
    /** What stubs.js' install gave: `g.m.perch`, `g.m.ui`, `g.m.commands`… */
    get m() { here(); return m; },
    /** The window's page (stubs.js' fakeView): `g.v.fire(message)` is what a click there sends. */
    get v() { here(); return v; },
    /** The window's GroupHost. */
    get host() { here(); return m.perch.profileGroups; },
    /**
     * The agents' own records of past sessions (stubs.js' store): `g.store.holds` is what a conversation's file holds.
     */
    get store() { return m.store; },
    labelsFile: path.join(home, '.config', 'agentic-works', 'profile-labels.json'),
    limitsDir: path.join(home, '.config', 'agentic-works', 'limits'),
    /** From now on no mark can be written: a file stands where their folder would be. */
    noLimits() { fs.rmSync(g.limitsDir, { recursive: true, force: true }); fs.writeFileSync(g.limitsDir, 'a file where the folder would be'); },

    // ---- the clock
    /** The window's time: 3:54 PM on 2026-12-24 at first. */
    now: () => clock,
    /** It is `h`:`min` on that day of December, and the window has noticed. */
    at(h, min, day = 24) { clock = at(day, h, min); g.host.tick(); },

    // ---- the accounts
    /**
     * Account `id` was refused at `limit`, as Claude Code names it ('five_hour', 'seven_day', 'seven_day_opus'…), which
     * ends at `ends`.
     */
    mark(id, limit, ends) { g.host.refused(id, { of: 'limit', limit, model: limitModel(limit), ends, code: '' }, { model: '' }); },
    /**
     * A usage reading of account `id` came in, asked just now (the clock goes on by a millisecond, as one asked in the
     * same moment as a mark says nothing of it). `percents`: what is used of each limit it lists, and it lists no
     * other: { session: 100, weekly_all: 40, Fable: 10 }. `resets`: when each resets, by the same names; else the
     * session in three hours, and the others in three days.
     */
    read(id, percents, resets = {}) {
      clock += 1;
      const { meter } = g.m.perch, folder = folderIn(id, home);
      const limits = Object.entries(percents).map(([name, percent]) => {
        const whole = name === 'session' || name === 'weekly_all';
        return { kind: whole ? name : 'weekly_scoped', percent, resetsAt: new Date(resets[name] || clock + (name === 'session' ? 3 : 72) * HOUR).toISOString(), model: whole ? null : name };
      });
      share(folder, home, { limits, fetchedAt: clock, askedAt: clock, answeredAt: clock });
      // taken in from the file at once, where the meter waits a moment for what another window writes
      meter.readings.delete(folder); meter.readingOf(folder);
      meter.emit('poll');
    },
    /**
     * Account `id`'s login is gone, as after `claude auth logout` in a terminal, and the window has noticed: a drawing
     * goes by what it read of a login (profileWarns) for five seconds, by the computer's clock.
     */
    signOut(id) { fs.rmSync(path.join(folderIn(id, home), '.credentials.json'), { force: true }); g.m.perch.profileWarns.clear(); },
    /** Account `id` was signed in again in this window. */
    signIn(id) { logIn(id, home); g.host.signedIn(id); },

    // ---- the window opened again
    /**
     * The window is opened again, with the tabs it had as they were last saved: that window, once its tabs are back.
     * `at`: its clock, [h, min, day], else this one's. This one follows nothing any more, but what a test does in it
     * still works; one that is to go as a real one does is disposed of first (g.m.perch.dispose()). `hold`: a promise
     * that every reading of a transcript waits for, and `holdHolds` the look for messages in one; `transcripts`: what
     * they read, else as here. `drawn`: false for a window whose page isn't drawn till the test does it, by its
     * `ready`. The window itself, its tabs not back yet, is `first` of what this returns, a promise too.
     */
    reload({ at: when, hold, holdHolds, transcripts = m.store.transcripts, drawn } = {}) {
      g.host.dispose();
      const first = openOn({ again: g, clock: when ? at(when[2] || 24, when[0], when[1]) : clock, past: { holds: m.store.holds, sessions: m.store.sessions, transcripts, hold, holdHolds }, drawn });
      const back = async () => {
        const next = await first;
        await until(() => next.m.perch.sessions.every(({ onward }) => !onward.settling && !(onward.wait && onward.wait.opening)));
        await flush();
        return next;
      };
      return Object.assign(back(), { first });
    },
    // ---- the profile panel: Add a Profile and Change…, through the panel's own messages, as its page sends them
    panel: {
      /**
       * Change…'s Save of profile `id`: its name and, with `label`, the Label box's text. Back once the panel has said
       * how it went, with what it said.
       */
      async edit(id, msg) {
        const p = g.m.perch.profileOf(id);
        return saved(panelFor({ edit: id }), { vendor: p.vendor, way: p.way, edit: id, ...msg });
      },
      /**
       * Add a Profile's Sign In…, for account `account` (with `useLogin`, Use This Login). Back once the profile is in
       * the list and the panel has said how its sign-in stands, not waiting for the login itself; with what it said.
       * `from`: the tab whose footer it was asked from.
       */
      async add({ name, account = name, from, ...more }) {
        g.m.changeConfig({ 'claude.executable': '/opt/claude' });   // what the sign-in's terminal is asked to run
        return saved(panelFor({ from }), { vendor: 'claude', name, ...(more.useLogin ? {} : { account }), ...more });
      },
    },
    /** The labels as their file has them: { [id]: label }. */
    labels: () => JSON.parse(fs.readFileSync(g.labelsFile, 'utf8')).labels,
    /** The id of the profile last in the list. */
    newest: () => g.m.perch.profiles.list.profiles.slice(-1)[0].id,
    /** This window's tab for `t`, another window's. */
    same: (t) => g.m.perch.get(t.id),

    // ---- a tab
    /** A Claude tab opened from the page: its Session. */
    tab() { g.v.fire({ type: 'new', kind: 'claude' }); return mine(m.perch.get(v.lastTabs().active)); },
    /** A copy of tab `t`'s conversation up to an answer of it (⑂ on its line), in a tab of its own: its Session. */
    async fork(t) {
      const had = m.perch.sessions.slice(), made = () => m.perch.sessions.find((s) => !had.includes(s));
      g.v.fire({ type: 'forkAt', sid: t.id, session: t.agentSessionId, at: 'an answer' });
      await until(made);
      return mine(made());
    },
    /**
     * `text` sent from tab `t`'s page. Back once the tab has done with it (its agent has it, or it is held), but not
     * waiting for one that itself waits until a process has ended (knobs.keepDone).
     */
    async say(t, text) {
      g.v.fire({ type: 'send', sid: t.id, text });
      for (let i = 0; i < 5; i++) await flush();
      if (!knobs.keepDone) await until(() => !t.sendWait);
    },
    /** The tab's last agent (stubs.js' FakeAgent), also once it is let go; undefined before its first. */
    agent: (t) => agents.get(t)[agents.get(t).length - 1],
    /**
     * Every agent the tab has had, each as the account it ran on and the texts it was sent: [['a', ['one', 'two']],
     * ['b', ['three']]].
     */
    runs: (t) => agents.get(t).map((a) => [Object.keys(NAMES).find((id) => (a.o.env || {}).CLAUDE_CONFIG_DIR === folderIn(id, home)), a.sent.map(String)]),
    /** What the page was told of the tab since it last drew it anew: a drawing begins with a `clear` and has it all. */
    events(t) { const all = v.events(t.id); return all.slice(all.map((e) => e.kind).lastIndexOf('clear') + 1); },
    /** The tab's notes: their words, and for each its buttons, [] for none. */
    lines: (t) => g.events(t).filter((e) => e.kind === 'note').map((e) => e.text),
    actions: (t) => g.events(t).filter((e) => e.kind === 'note').map((e) => e.actions || []),
    /** Presses the button `action` under the tab's last line, if it has that one. */
    press(t, action) {
      const line = g.events(t).filter((e) => e.kind === 'note').pop();
      if (line && (line.actions || []).some((a) => a.id === action)) g.v.fire({ type: 'noteAction', sid: t.id, action, ...(line.nid ? { nid: line.nid } : {}) });
    },
    /** The user's bubbles in the tab: their words, those taken back left out. */
    bubbles(t) {
      const all = g.events(t), gone = new Set(all.filter((e) => e.kind === 'unqueued' && e.ok).map((e) => e.qid));
      return all.filter((e) => e.kind === 'user' && !gone.has(e.qid)).map((e) => e.text);
    },
    /** Whether the tab works, as the page was told, each change once: [true, false] after one turn. */
    busy: (t) => v.events(t.id).filter((e) => e.kind === 'busy').map((e) => e.busy).filter((on, i, all) => on !== (i > 0 && all[i - 1])),
    /** What stands in the tab's box, put back there since a message last went: joined as the page joins it. */
    box(t) {
      let text = '';
      for (const { type, sid, ev = {} } of v.got) {
        if (sid !== t.id) continue;
        if (type === 'sent') text = '';
        else if (ev.kind === 'fill') text = ev.text;
        else if (ev.kind === 'insert') text += (text && !/\s$/.test(text) ? ' ' : '') + ev.text;
      }
      return text;
    },
  };
  opened.push(g);
  return g;
}

module.exports = { open, closeAll, at, until, NAMES, PROFILES, newHome };
