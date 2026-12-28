'use strict';
// Where the keeper of a company's sign-ins (keeper.js) meets VS Code (docs/notes/140-sign-ins.kept-in-vs-code.md). It
// tells the keeper which sign-ins the company file names, what this window is, and what the user's switch says; and it
// makes the service that the parts get as `signIns`: a token renewed before its time, and the switch in the sidebar.
//
// For someone who never turns the switch on, nothing here reads a secret, asks the keyring, makes a file or a folder,
// or logs a line.
const os = require('node:os');
const path = require('node:path');
const { oldLockDir } = require('../parts/jira/src/auth');
const { Keeper } = require('./keeper');
const { createRecords } = require('./keeperRules');
const { placeFor, passwordStores, askKeyring, createKeeperStorage } = require('./keeperStorage');
const { fileKey } = require('./keptFile');
const { renewWith } = require('./renewCommand');
const { createFits } = require('./toolVersion');

const SETTING = 'agenticWorks.keepSignIns';
const NOTHING = ['', ''];
// What the line under the switch says while the storage can't be used, and on hover
const WAITING = {
  nextStart: ["From VS Code's next start",
    "VS Code has to be quit and started once, to see that it keeps what it is given. Reloading a window isn't enough."],
  closed: ['Waiting: the keyring is closed', "Restart VS Code and enter the keyring's password."],
  noKeyring: ['Waiting: no keyring answers',
    "VS Code keeps secrets in the computer's keyring, and none answered. Once one runs, restart VS Code."],
  unread: ["Waiting: VS Code's storage doesn't answer", 'The sign-ins stay as they are until it does. If this stays, restart VS Code.'],
};

/**
 * The small line under the switch and what it says on hover, from the keeper's status(). When one sign-in is kept and
 * another isn't, the line names the first and the hover the other.
 */
function switchLine(on, { state, kept, notKept }) {
  if (!on || state === null) return NOTHING;
  if (WAITING[state]) return WAITING[state];
  const whys = notKept.map(({ name, why }) => `${name}: ${why}.`).join(' ');
  if (kept.length) return [`Kept: ${kept.join(', ')}`, whys && `Not kept: ${whys}`];
  return notKept.length ? [`Not kept: ${notKept.map(({ name }) => name).join(', ')}`, whys] : NOTHING;
}

// The computer's own time. A look that is still to come doesn't hold a process open.
const clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  every(ms, fn) {
    const timer = setInterval(fn, ms);
    timer.unref();
    return { dispose: () => { clearInterval(timer); } };
  },
};

/**
 * The keeper of this window, or null where there is nothing for one: the company file names no sign-in that can be
 * kept, and none was kept earlier.
 * @param {object} o
 *   context: Agentic Works' own; company: the company file as it was read at this start, or null when it is missing or
 *   not valid, and then what is kept is put back; log: (line) => void; makeKeeper: for tests
 * @returns {{ service: object, begin: () => void, settingChanged: (event) => void, stop: () => Promise<void> } | null}
 */
function createKeepSignIns({ vscode, context, company, home = os.homedir(), env = process.env, platform = process.platform, log,
  makeKeeper = (given) => new Keeper(given) }) {
  if (!context.globalStorageUri) return null;
  const dir = path.join(context.globalStorageUri.fsPath, 'sign-ins');
  const records = createRecords(dir);

  // Whether a setting of the user's names this file. A repository's own value never counts, as in the Jira part: it
  // could else have a sign-in put back into its file, or keep the keeper out of that part's locks.
  const isSetAs = (key, file) => {
    const { globalValue, defaultValue } = vscode.workspace.getConfiguration().inspect(key) || {};
    const set = globalValue ?? defaultValue;
    if (typeof set !== 'string') return false;
    return path.resolve(set.startsWith('~/') ? path.join(home, set.slice(2)) : set) === path.resolve(file);
  };

  // The Teams part can't live with a kept file yet, so the one it reads stays as it is
  const servers = company ? company.mcpServers : [];
  const named = servers.filter(({ connect: { keep, doneWhen } }) => keep && !isSetAs('teams.signIn.tokenFile', doneWhen.file))
    .map(({ id, name, connect: { keep, doneWhen } }) => ({ id, name, file: doneWhen.file, renew: keep.renew, from: keep.from }));
  if (!named.length && !records.all().length) return null;

  const said = new Set();
  const say = (line) => { try { log(`Sign-ins: ${line}`); } catch (_) { /* its channel has been closed */ } };
  const sayOnce = (line) => { if (!said.has(line)) say(line); said.add(line); };

  const settings = () => vscode.workspace.getConfiguration('agenticWorks');
  const isOn = () => settings().get('keepSignIns') === true;
  const start = env.VSCODE_PID;
  const place = placeFor({
    platform,
    start,
    // up to Electron 37 VS Code says Unity in the second on Ubuntu, and keeps the desktop's own name in the first
    desktop: env.ORIGINAL_XDG_CURRENT_DESKTOP || env.XDG_CURRENT_DESKTOP,
    remoteName: vscode.env.remoteName,
    desktopUi: vscode.env.uiKind === vscode.UIKind.Desktop,
    stores: platform === 'linux' ? passwordStores({ env, home, appRoot: vscode.env.appRoot }) : [],
  });
  const sayPlace = () => { if (place && isOn()) sayOnce(`they can't be kept in VS Code's storage here (${place})`); };
  sayPlace();

  // Whoever takes more than one lock takes them in this order, or two could wait for each other. The Jira part's own
  // two, in its order, keep out a window that still runs an older version of it.
  const share = path.join(home, '.local', 'share', 'agentic-works');
  const locksOf = (file) => [
    { dir: path.join(share, 'sign-ins', fileKey(file)), make: true },
    ...(isSetAs('jira.signIn.tokenFile', file) ? [{ dir: path.join(share, 'jira'), make: true }, { dir: oldLockDir(home), make: false }] : []),
  ];

  const keeper = makeKeeper({
    named, isOn, records, locksOf, renewWith, start, clock,
    // Where they can't be kept there is a keeper all the same, with no storage: one kept earlier can't be renewed
    // there, and the parts have to hear that. A Mac's Keychain asks nothing, so there it isn't asked about.
    storage: place ? null : createKeeperStorage({ secrets: context.secrets, dir, start, askKeyring: platform === 'darwin' ? null : askKeyring }),
    fits: createFits({ servers, memory: context.globalState }),
    app: (company && company.title) || 'Agentic Works',
    log: say,
  });

  const listeners = new Set();
  const tell = () => {
    for (const fn of [...listeners]) {
      try { fn(); } catch (err) { say(`a listener threw: ${(err && err.message) || err}`); }
    }
  };
  // The sidebar goes on whatever the keeper does. Its error's own words aren't logged: they may quote a file.
  const fromKeeper = (ask, otherwise) => {
    try { return ask(); } catch (err) {
      sayOnce(`the keeper can't say how it is (${(err && (err.code || err.name)) || 'no code'})`);
      return otherwise;
    }
  };
  fromKeeper(() => keeper.onDidChange(tell));

  const service = {
    renew: (file, how) => keeper.renew(file, how),
    keptHere: (file) => keeper.keptHere(file),
    /** What the sidebar's switch shows, `{ on, line, hover }`, or null where it could do nothing. */
    switchNow() {
      if (place || !named.length) return null;
      const on = isOn(), [line, hover] = fromKeeper(() => switchLine(on, keeper.status()), NOTHING);
      return { on, line, hover };
    },
    /** The user's own setting, which wins over the company's. Rejects when VS Code can't write it. */
    async choose(on) {
      if (typeof on === 'boolean') await settings().update('keepSignIns', on, vscode.ConfigurationTarget.Global);
    },
    async openSetting() {
      try { await vscode.commands.executeCommand('workbench.action.openSettings', SETTING); } catch (err) {
        say(`the setting can't be opened: ${(err && err.message) || err}`);
      }
    },
    /** `fn` is called when what switchNow() says may have changed. */
    onDidChange(fn) {
      listeners.add(fn);
      return { dispose: () => { listeners.delete(fn); } };
    },
  };

  return {
    service,
    begin: () => { keeper.begin(); },
    settingChanged(event) {
      if (!event.affectsConfiguration(SETTING)) return;
      sayPlace();
      tell();
      keeper.changed();
    },
    stop: () => keeper.stop(),
  };
}

module.exports = { createKeepSignIns, switchLine };
