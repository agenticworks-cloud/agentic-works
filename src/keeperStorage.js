'use strict';
// Where a company's sign-ins can be kept in VS Code's secret storage, whether that storage lasts there, and its entries
// (docs/notes/140-sign-ins.kept-in-vs-code.md). Where VS Code finds no keyring, or a closed one, it keeps secrets in
// memory and doesn't say so. Nothing here logs, and no error made here holds what was read: it can be a sign-in.
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileKey } = require('./keptFile');

const PREFIX = 'agenticWorks.signIns.';
const MARK = `${PREFIX}mark`;
// the values of password-store that are GNOME's keyring; any other is no better than a file, or isn't known
const KEYRING_STORES = ['gnome', 'gnome-keyring', 'gnome-libsecret'];
const BUSCTL = ['--user', '--json=short', '--timeout=3', 'get-property', 'org.freedesktop.secrets',
  '/org/freedesktop/secrets/aliases/default', 'org.freedesktop.Secret.Collection', 'Locked'];

/**
 * '' where the keeper can work, else why it can't. `start` is VSCODE_PID, the number of VS Code's main process, which
 * tells one start from another; `stores` is what passwordStores says.
 */
function placeFor({ platform, desktop, remoteName, desktopUi, start, stores }) {
  // the window is over SSH, WSL or a container, or in a browser: the sign-ins stay in their files
  if (remoteName || !desktopUi) return 'remote';
  // neither a Mac nor Linux: the sign-ins stay in their files
  if (platform !== 'darwin' && platform !== 'linux') return 'platform';
  // VS Code doesn't say which start of it this is, so it can't be seen to keep anything: the files stay
  if (!start) return 'start';
  // a Mac: the sign-ins can be kept, as its Keychain asks nothing
  if (platform === 'darwin') return '';
  // a Linux desktop other than GNOME, where storing could bring up a dialog: the files stay. VS Code knows the name
  // letter for letter
  if (!String(desktop || '').split(':').includes('GNOME')) return 'desktop';
  // VS Code is set to keep its secrets some other way than in GNOME's keyring: the files stay
  if (stores.some((store) => !KEYRING_STORES.includes(store))) return 'weaker';
  // GNOME: the sign-ins can be kept
  return '';
}

// what a file says, or undefined where it is missing, can't be read or doesn't parse
const readAs = (file, parse) => {
  try {
    return parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return undefined;
  }
};

// argv.json is in the portable folder, or in the home folder under the name that VS Code's product.json gives
function argvFile(env, home, appRoot) {
  if (env.VSCODE_PORTABLE) return path.join(env.VSCODE_PORTABLE, 'argv.json');
  if (!home) return null;
  const product = appRoot && readAs(path.join(appRoot, 'product.json'), JSON.parse);
  const name = product && product.dataFolderName;
  return path.join(home, typeof name === 'string' && name ? name : '.vscode', 'argv.json');
}

// Each password-store in argv.json that has a text after it, whatever else is wrong with the file. It isn't parsed, as
// VS Code damages it itself: a second after it has read the file, it may put lines of its own in the place of the last
// two characters, a } or the end of a text among them. A text that is cut short so is none of the keyring's names. Such
// a file counts at the later starts too, when VS Code can't read it and goes by its defaults: once the user mends it,
// the weaker store is back, and a sign-in taken over meanwhile would be out of reach.
// A comment sets nothing, and // or /* inside a text is no comment. A text with no end is over with its line. One is
// taken a piece at a time: letter by letter, a very long one would be too much for the stack.
const TEXT_OR_COMMENT = /("(?:[^"\\\n]+|\\.)*"?)|\/\/.*|\/\*[\s\S]*?(?:\*\/|$)/g;
const argvStores = (text) => {
  const bare = text.replace(TEXT_OR_COMMENT, '$1');
  return [...bare.matchAll(/"password-store"\s*:\s*"([^"]+)/g)].map(([, store]) => store);
};

// The arguments can hold other things of the user's, so only password-store is taken from them. VS Code rewrites its
// command line as one string, with spaces between the arguments and one NUL at the end.
function argumentStores(pid, proc) {
  if (!/^\d+$/.test(pid)) return [];
  const args = readAs(path.join(proc, pid, 'cmdline'), (text) => text.split(/[\0 ]+/)) || [];
  const flag = '--password-store';
  return args.flatMap((arg, i) => {
    // what follows a bare flag is its value only when it is no option itself
    if (arg === flag) return args[i + 1] && !args[i + 1].startsWith('-') ? [args[i + 1]] : [];
    return arg.startsWith(`${flag}=`) && arg.length > flag.length + 1 ? [arg.slice(flag.length + 1)] : [];
  });
}

/** What password-store is set to, in argv.json and in the arguments VS Code was started with; [] when neither says. */
function passwordStores({ env, home, appRoot, proc = '/proc' }) {
  const file = argvFile(env, home, appRoot);
  return [...((file && readAs(file, argvStores)) || []), ...argumentStores(env.VSCODE_PID, proc)];
}

// no shell, and neither a long wait nor much output
const runProgram = (cmd, args) => new Promise((resolve, reject) => {
  childProcess.execFile(cmd, args, { encoding: 'utf8', timeout: 5000, maxBuffer: 4096 },
    (error, stdout) => (error ? reject(error) : resolve(stdout)));
});

/** Whether the default keyring is 'open' or 'closed', or 'none' answers. Asking shows the user nothing. */
async function askKeyring({ run = runProgram } = {}) {
  try {
    const answer = JSON.parse(await run('busctl', BUSCTL));
    if (answer.type === 'b' && typeof answer.data === 'boolean') return answer.data ? 'closed' : 'open';
  } catch (e) {
    // no busctl, no service or no answer in time: the same as none
  }
  return 'none';
}

const readMark = (text) => {
  try {
    const { id, start } = JSON.parse(text);
    if (typeof id === 'string' && /^[0-9a-f]{16}$/.test(id) && typeof start === 'string') return { id, start };
  } catch (e) {
    // no mark, or nothing that is one: the parser's error would quote it
  }
  return null;
};

/**
 * VS Code's storage as the keeper uses it. `secrets` is its SecretStorage, `dir` the folder for keyring.json, `start`
 * this start's VSCODE_PID and `askKeyring` the question to the keyring, null on a Mac.
 */
function createKeeperStorage({ secrets, dir, start, askKeyring }) {
  const keyringFile = path.join(dir, 'keyring.json');
  const entryKey = (file) => PREFIX + fileKey(file);
  let state = null;
  let id = null;
  let finding = null;

  // What the first window of a start found without a mark holds for all its windows. A closed or missing keyring: VS
  // Code asks for its key only as it starts, so one that opens later doesn't help. A mark stored: where VS Code keeps
  // secrets in memory, each window has a memory of its own, and each store would bring up its notification again.
  const remembered = () => {
    const kept = readAs(keyringFile, JSON.parse);
    return kept && kept.start === start && ['closed', 'noKeyring', 'nextStart'].includes(kept.state) ? kept.state : null;
  };
  const remember = (what) => {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(keyringFile, JSON.stringify({ start, state: what }), { mode: 0o600 });
      fs.chmodSync(keyringFile, 0o600);   // one that was there keeps its mode otherwise
    } catch (e) {
      // this window still has its answer; another one finds out by itself
    }
  };

  // Process numbers come round again, so a mark that has been found by a later start no longer names one.
  const settle = async (mark) => {
    if (mark.start === '') return;
    try {
      await secrets.store(MARK, JSON.stringify({ id: mark.id, start: '' }));
    } catch (e) {
      // it lasts all the same; a later start tries again
    }
  };

  async function look() {
    const mark = readMark(await secrets.get(MARK));
    if (mark) {
      // stored in this start: whether it is still there after a restart isn't known yet, so the files stay for now
      if (mark.start === start) return 'nextStart';
      // it was there after a restart: the sign-ins can be kept
      await settle(mark);
      id = mark.id;
      return 'lasts';
    }
    // asked before the note is read, as another window may find the keyring closed while this one asks
    const keyring = askKeyring === null ? 'open' : await askKeyring();
    const before = remembered();
    if (before) return before;
    if (keyring !== 'open') {
      // closed: the user didn't give its password; noKeyring: the computer has none that answers. The files stay until
      // VS Code is started again
      const what = keyring === 'closed' ? 'closed' : 'noKeyring';
      remember(what);
      return what;
    }
    // nothing secret in it, and always a new id, so that a storage that was reset never passes for the old one
    remember('nextStart');   // first, so that no other window stores one meanwhile
    try {
      await secrets.store(MARK, JSON.stringify({ id: crypto.randomBytes(8).toString('hex'), start }));
    } catch (e) {
      // no mark, so no note of one: the next find tries again
      try { fs.rmSync(keyringFile, { force: true }); } catch (_) { /* e says what went wrong */ }
      throw e;
    }
    // the first time: the sign-ins can be kept from VS Code's next start, if the mark is there then
    return 'nextStart';
  }

  return {
    find() {
      if (!finding) {
        finding = look().then((found) => (state = found), (error) => {
          finding = null;
          throw error;
        });
      }
      return finding;
    },
    state: () => state,
    /** This storage's id, once it is known to last. */
    id: () => id,
    async entry(file) {
      const text = await secrets.get(entryKey(file));
      try {
        const { file: of, signIn } = JSON.parse(text);
        if (path.resolve(of) === path.resolve(file) && signIn && typeof signIn === 'object' && !Array.isArray(signIn)) {
          return { file: of, signIn };
        }
      } catch (e) {
        // none, or not one of ours: the parser's error would quote it
      }
      return null;
    },
    async keep(file, signIn) {
      await secrets.store(entryKey(file), JSON.stringify({ file, signIn }));
    },
    async forget(file) {
      await secrets.delete(entryKey(file));
    },
  };
}

module.exports = { placeFor, passwordStores, askKeyring, createKeeperStorage };
