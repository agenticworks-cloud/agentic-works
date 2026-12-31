'use strict';
// One VS Code window of twoWindows.js, a process of its own: the extension on the stubs (stubs.js), its agents fakes,
// its sockets and its files real. What is said to an agent, and what it answers, is on record in the home, as with the
// real ones: every window there can read it, and go on with it. The test asks for what is to be done in the window as
// the source of a function, which is called here with `w`: what install gave, and
// - chat({ kind, where, title, say }): a new chat, its page ready; returns its id. `kind` is 'claude' or 'codex',
//   `where` 'editor' or 'sidebar', and `say` its first message, a turn that lasts until its agent's finish() when it
//   begins with "hold". A turn ends with its result here, as the real agents' do;
// - fire(sid, msg): what the page of chat `sid` says, as its script would post it; got(sid): all that it was sent. The
//   chat may be another window's that has a shared tab here;
// - page(sid): that page itself, with its script (shownPage.js), from the first time a test asks for it: before the
//   page comes, in the step in which its tab is opened;
// - show(sid): he goes to the tab on another window's chat `sid` that VS Code has brought back: it has a page now. As
//   with VS Code, a tab that was open as the window ended waits for that when it is opened again;
// - screen(): what this window shows and has shown its user, for a test to say that something else left it as it was:
//   its `tabs`, each with how often it was brought back to the front; what was `said`, in messages, in the status bar
//   and of progress; what stands in the status bar, its `bars`; `asked`, in lists, boxes and dialogs; `opened`: files,
//   addresses, terminals, the side bar brought up, and every command but the SILENT ones; and what was `copied`;
// - link: its connection to the others (windowLink.js), another one after each start: link.offices()[0].drop() breaks
//   one and ends no process; started: a promise that is kept once it has connected to the windows that were there.
const fs = require('fs'), path = require('path');
const sharedTabs = require('../src/sharedTabs');
const windowLink = require('../src/windowLink');
const { install, fakeView, knobs, PRICES } = require('./stubs');

const TIMES = { poll: 100, retry: [0, 10, 50, 200] }, LOOK = 20;   // ms: a test waits for none of the real ones
const LIMIT = 10000;                                    // how long `until` waits
// The commands that show the user nothing: they lock a group of editors, or ask another extension something. Any other
// that the extension runs counts as one that opens something, known here or not: one that is missing in this list is
// seen by the tests, where one missing in a list of those that open would be overlooked
const SILENT = new Set(['workbench.action.lockEditorGroup', 'workbench.action.unlockEditorGroup',
  'agenticWorks.applySkillCatalog', 'agenticWorks.skillCatalogList', 'agenticWorks.syncCompanySkills',
  'chirp.activeConversationFile', 'gannet.activeRepoPageFile', 'jay.activeIssueFile', 'jay.activePageFile', 'pigeon.activeThreadFile',
  'chirp.itemChatOfFile', 'gannet.itemChatOfFile', 'jay.itemChatOfFile', 'gannet.copies', 'gannet.workspaces', 'jay.linkRules']);

const w = {};
let side = null;        // the side bar's page, once it is drawn
const broughtUp = [];   // 'the side bar', each time it was
const pages = new Map();   // those that run, by their panel

/** The page that shows chat `sid` here: that of its tab, its own or a shared one, or the side bar's. */
function pageOf(sid) {
  const e = w.perch.panels.get(sid) || w.perch.others.tabs.get(sid), page = e ? e.panel : side;
  if (!page) throw new Error(`chat ${sid} has no page in this window`);
  return page;
}
/** `x` as it can be sent to the test: an address as its path, and no functions. */
const plain = (x) => JSON.parse(JSON.stringify(x, (_, v) => (typeof v?.fsPath === 'string' ? v.fsPath : v)));

const helpers = {
  chat({ kind = 'claude', where = 'editor', title, say } = {}) {
    if (where === 'sidebar' && !side) {
      side = fakeView();
      side.view.show = () => { broughtUp.push('the side bar'); };
      w.registered['perch.main'].resolveWebviewView(side.view);
      side.fire({ type: 'ready' });
    }
    const s = w.perch.addSession(kind, { location: where, name: title });
    if (where === 'editor') for (const msg of [{ type: 'ready' }, { type: 'frame', focused: 1 }]) pageOf(s.id).fire(msg);   // in front, it has VS Code's focus
    if (say) w.fire(s.id, { type: 'send', text: say });
    return s.id;
  },
  fire(sid, msg) { pageOf(sid).fire({ sid, ...msg }); },
  got: (sid) => pageOf(sid).got,
  page(sid) {
    const panel = pageOf(sid);
    if (!pages.has(panel)) pages.set(panel, require('./shownPage').shown(panel));   // jsdom takes its time to load
    return pages.get(panel);
  },
  show(sid) {
    const t = w.ui.waiting.find((x) => x.sid === sid);
    w.ui.waiting.splice(w.ui.waiting.indexOf(t), 1);
    w.restorePanel(sid, t.label, 'perch.shared');
  },
  screen() {
    const { ui } = w;
    return plain({
      tabs: [   // those without a page yet, then those that have one
        ...ui.waiting.map(({ label, input }) => ({ viewType: input.viewType.replace('mainThreadWebview-', ''), title: label, active: false, reveals: 0 })),
        ...ui.panels.filter((p) => !p.disposed).map(({ viewType, title, active, reveals }) => ({ viewType, title, active, reveals })),
      ],
      said: [...ui.infos, ...ui.warnings, ...ui.errors, ...ui.statusMessages.map(([text]) => text), ...ui.progress],
      bars: ui.bars.filter((b) => b.shown).map((b) => b.text),
      asked: [
        ...ui.quickPicks.map(({ options }) => options), ...ui.lists.map(({ title, placeholder }) => ({ title, placeholder })),
        ...ui.asked.map(({ title, prompt }) => ({ title, prompt })), ...ui.dialogs.map(({ title }) => ({ title })),
      ],
      opened: [
        ...ui.opened, ...ui.external, ...ui.terminals.map(({ o, shows }) => ({ terminal: o.name, shows })), ...broughtUp,
        ...ui.executedWith.filter(([id]) => !SILENT.has(id)),
      ],
      copied: ui.copied,
    });
  },
};

/**
 * The window starts, on what it had saved in `file`, or as `state` and `globals` say when there is none; `link` changes
 * its connection: { number, times, hello }, and `tabs` the times of its shared tabs. `loses` names those of these tabs
 * that VS Code has lost as the window ended. With `of`, another window's name, it is opened on what that one had saved,
 * as a second window of one workspace is, and the folder where the extension keeps its files is the same one. The rest
 * of `options` is install's. What it saves is on the disk at once, for the one that starts after a kill().
 */
async function start({ name, home, file, turn, options: { state, globals, link = {}, tabs, loses = [], of, config, ...options } }) {
  knobs.window = `${name}${turn}-`; knobs.results = true;
  knobs.records = path.join(home, 'records'); fs.mkdirSync(knobs.records, { recursive: true });
  const { createWindowLink } = windowLink, { createSharedTabs } = sharedTabs;
  sharedTabs.createSharedTabs = (view, o) => createSharedTabs(view, { ...o, times: { ...o.times, look: LOOK, ...tabs } });
  windowLink.createWindowLink = (o) => {
    const made = createWindowLink({ ...o, ...link, hello: { ...o.hello, ...link.hello }, times: { ...TIMES, ...link.times } });
    w.link = { ...made, start: () => (w.started = made.start()) };
    return w.link;
  };
  const from = of ? path.join(home, `${of}.json`) : file, kept = fs.existsSync(from) ? JSON.parse(fs.readFileSync(from, 'utf8')) : { state, globals }, storage = `${from}.storage`;
  fs.mkdirSync(storage, { recursive: true });
  fs.writeFileSync(path.join(storage, 'litellm-prices.json'), JSON.stringify(PRICES));   // or it would look for them
  Object.assign(w, install(kept.state, {
    machine: { home, profilesFile: path.join(home, 'profiles.json') }, workspaceFolders: [path.join(home, 'works')], context: { globalStorageUri: { fsPath: storage } }, ...options,
    globals: kept.globals, config: { newTabs: 'editor', 'otherWindows.enabled': true, ...config },
  }), helpers);
  // VS Code has brought back the tabs that were in editors, each without a page until it is shown, by the names that
  // they had. Of those on other windows' chats it knows itself what each is called, and whose chat its page showed
  const names = new Map((kept.state?.['perch.sessions.v1']?.sessions || []).map(({ id, title }) => [id, title]));
  for (const s of w.perch.sessions) if (s.location === 'editor' && s.paneled) w.waitingTab(names.get(s.id));
  for (const { label, sid } of kept.shared || []) if (!loses.includes(label)) w.waitingTab(label, { type: 'perch.shared' }).sid = sid;
  const shared = () => [...w.ui.waiting.filter((t) => t.sid), ...w.perch.others.tabs.all().map(({ sid, panel }) => ({ label: panel.title, sid }))].map(({ label, sid }) => ({ label, sid }));
  w.save = () => {
    fs.writeFileSync(`${file}.new`, JSON.stringify({ state: w.memento._dump(), globals: w.globalState._dump(), shared: shared() }));
    fs.renameSync(`${file}.new`, file);
  };
  for (const store of [w.memento, w.globalState]) {
    const { update } = store;
    store.update = (...x) => { const done = update(...x); w.save(); return done; };
  }
  w.save();
  await w.started;
}

async function until({ source, args }) {
  for (const end = Date.now() + LIMIT; ; await new Promise((r) => setTimeout(r, 5))) {
    const value = await call(source, args);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${source}, given ${JSON.stringify(args)}\nits log of the other windows:\n${w.ui.traces.filter((l) => l.includes('other windows:')).slice(-20).join('\n')}`);
  }
}

const DOES = {
  start, until,
  run: ({ source, args }) => call(source, args),
  /** It closes, as VS Code closes a window: what the extension asked to be told of its end is. */
  async quit() {
    await w.ext.deactivate();
    for (const x of w.context.subscriptions) await x.dispose();
    process.exit(0);
  },
};
const call = (source, args) => new Function('require', `return (${source});`)(require)(w, ...args);

process.on('message', async ({ id, how, ...what }) => {
  let answer = { id };
  try { answer.value = await DOES[how](what); w.save(); } catch (e) { answer = { id, error: String((e && e.stack) || e) }; }
  try { process.send(answer); } catch (e) { process.send({ id, error: `what it gave can't be sent: ${e.message}` }); }
});
process.on('disconnect', () => process.exit(1));   // the test has gone, however it went
