'use strict';
// Where a Claude sign-in's page opens (note 205, "Where a sign-in opens"): in the system's browser for https pages, in
// the browser profile signed in to the account the sign-in is for, else in a private window, where no account is
// signed in to claude.ai. And the script Claude Code hands its page to, as the program BROWSER names, which writes it
// where the window that started the sign-in reads it. No VS Code here: the window's half is in meterHost.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { shellQuote } = require('./binaries');

const CATCHER_PREFIX = 'sign-in-';         // a sign-in's folder, under the folder the window gives (makeCatcher)
const STALE_MS = 24 * 3600e3;              // a folder left this long by a window that closed is dropped
const START_SETTLE_MS = 1500;              // a browser still running this long after its start has started

// Chromium's family opens the profile signed in to the account, else a private window; Firefox's profiles name no
// account, so it opens a private window only
const CHROME = { name: 'Chrome', flag: '--incognito', where: 'a Chrome incognito window' };
const CHROMIUM = { name: 'Chromium', flag: '--incognito', where: 'a Chromium incognito window' };
const EDGE = { name: 'Edge', flag: '--inprivate', where: 'an Edge InPrivate window' };
const BRAVE = { name: 'Brave', flag: '--incognito', where: 'a Brave private window' };
const FIREFOX = { name: 'Firefox', flag: '--private-window', where: 'a Firefox private window' };

// Linux, by desktop file: the browser, and where it keeps its profiles (cfg: XDG_CONFIG_HOME, else ~/.config), as a
// package, a snap or a Flatpak installs it. Stable channels only (note 205)
const LINUX = {
  'google-chrome.desktop': [CHROME, (cfg) => path.join(cfg, 'google-chrome')],
  'com.google.Chrome.desktop': [CHROME, (cfg, home) => path.join(home, '.var/app/com.google.Chrome/config/google-chrome')],
  'chromium.desktop': [CHROMIUM, (cfg) => path.join(cfg, 'chromium')],
  'chromium-browser.desktop': [CHROMIUM, (cfg) => path.join(cfg, 'chromium')],
  'chromium_chromium.desktop': [CHROMIUM, (cfg, home) => path.join(home, 'snap/chromium/common/chromium')],
  'org.chromium.Chromium.desktop': [CHROMIUM, (cfg, home) => path.join(home, '.var/app/org.chromium.Chromium/config/chromium')],
  'microsoft-edge.desktop': [EDGE, (cfg) => path.join(cfg, 'microsoft-edge')],
  'com.microsoft.Edge.desktop': [EDGE, (cfg, home) => path.join(home, '.var/app/com.microsoft.Edge/config/microsoft-edge')],
  'brave-browser.desktop': [BRAVE, (cfg) => path.join(cfg, 'BraveSoftware/Brave-Browser')],
  'brave_brave.desktop': [BRAVE, (cfg, home) => path.join(home, 'snap/brave/current/.config/BraveSoftware/Brave-Browser')],
  'com.brave.Browser.desktop': [BRAVE, (cfg, home) => path.join(home, '.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser')],
  'firefox.desktop': [FIREFOX, null],
  'firefox_firefox.desktop': [FIREFOX, null],
  'org.mozilla.firefox.desktop': [FIREFOX, null],
  'firefox-esr.desktop': [FIREFOX, null],
};
// macOS, by bundle id as LaunchServices keeps it (lowercased): the browser, and its folder in ~/Library/Application Support
const MAC = {
  'com.google.chrome': [CHROME, 'Google/Chrome'],
  'org.chromium.chromium': [CHROMIUM, 'Chromium'],
  'com.microsoft.edgemac': [EDGE, 'Microsoft Edge'],
  'com.brave.browser': [BRAVE, 'BraveSoftware/Brave-Browser'],
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const readUtf8 = (p) => fs.readFileSync(p, 'utf8');
/** A program's output, '' when it fails or takes over 3 s. */
const runOut = (cmd, args) => new Promise((resolve) => {
  try { execFile(cmd, args, { timeout: 3000, encoding: 'utf8' }, (err, stdout) => resolve(err ? '' : String(stdout || ''))); } catch (_) { resolve(''); }
});
const firstLine = (s) => String(s || '').split('\n')[0].trim();

/** The Exec value's words, as a shell-free split of the Desktop Entry spec reads them: double quotes, and \" \` \$ \\ in them. */
function splitExec(s) {
  const out = [];
  let cur = '', has = false, quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '\\' && i + 1 < s.length && '"`$\\'.includes(s[i + 1])) cur += s[++i];
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') { quoted = true; has = true; }
    else if (/\s/.test(ch)) { if (has) { out.push(cur); cur = ''; has = false; } }
    else { cur += ch; has = true; }
  }
  if (has) out.push(cur);
  return out;
}

/**
 * What a desktop file's [Desktop Entry] runs: its Exec line's words, the string escapes read first (\s \n \t \r \\),
 * then the quoting; the field codes (%U and the rest) and a Flatpak's file-forwarding markers (@@u, @@) dropped, %% for
 * %. Null when there is no Exec there, or nothing in it to run.
 */
function execArgv(text) {
  let inEntry = false, exec = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (/^\[.*\]$/.test(line)) { inEntry = line === '[Desktop Entry]'; continue; }
    if (inEntry && exec === null && /^Exec\s*=/.test(line)) exec = line.replace(/^Exec\s*=\s*/, '');
  }
  if (exec === null) return null;
  const value = exec.replace(/\\([sntr\\])/g, (m, c) => ({ s: ' ', n: '\n', t: '\t', r: '\r', '\\': '\\' })[c]);
  const words = splitExec(value).filter((w) => !/^%[a-zA-Z]$/.test(w) && !/^@@[a-z]?$/.test(w)).map((w) => w.replace(/%%/g, '%'));
  return words.length ? words : null;
}

/** The desktop file `id` is found in: the user's data folder first, then the system's, a snap's and a Flatpak's. */
function desktopFile(id, env, home, exists) {
  const dataHome = env.XDG_DATA_HOME || path.join(home, '.local/share');
  const dataDirs = String(env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean);
  const dirs = [dataHome, ...dataDirs, '/var/lib/snapd/desktop', path.join(home, '.local/share/flatpak/exports/share'), '/var/lib/flatpak/exports/share'];
  for (const d of [...new Set(dirs)]) {
    const f = path.join(d, 'applications', id);
    if (exists(f)) return f;
  }
  return null;
}

/** Linux's browser for https pages, as xdg-open finds it: { kind, prefix, profiles }, or null for one this doesn't steer. */
async function linuxBrowser({ env, home, run, readFile, exists }) {
  const id = firstLine(await run('xdg-mime', ['query', 'default', 'x-scheme-handler/https'])) || firstLine(await run('xdg-settings', ['get', 'default-web-browser']));
  if (!own(LINUX, id)) return null;
  const file = desktopFile(id, env, home, exists);
  let prefix = null;
  try { prefix = file ? execArgv(readFile(file)) : null; } catch (_) { /* can't be read */ }
  if (!prefix) return null;
  const [kind, folder] = LINUX[id];
  return { kind, prefix, profiles: folder ? folder(env.XDG_CONFIG_HOME || path.join(home, '.config'), home) : '' };
}

/** macOS's browser for https pages, LaunchServices' handler (Safari when none is set): as linuxBrowser gives it, or null. */
async function macBrowser({ home, run }) {
  const plist = path.join(home, 'Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist');
  let handlers = null;
  try { handlers = JSON.parse(await run('plutil', ['-extract', 'LSHandlers', 'json', '-o', '-', plist])); } catch (_) { return null; }
  if (!Array.isArray(handlers)) return null;
  const h = handlers.find((x) => x && x.LSHandlerURLScheme === 'https');
  const bundle = h && typeof h.LSHandlerRoleAll === 'string' ? h.LSHandlerRoleAll : '';
  if (!own(MAC, bundle.toLowerCase())) return null;
  const [kind, folder] = MAC[bundle.toLowerCase()];
  return { kind, prefix: ['open', '-n', '-b', bundle, '--args'], profiles: path.join(home, 'Library/Application Support', folder) };
}

/** A browser's profiles signed in to an account, from its Local State: [{ dir, name, email }]; [] when it can't be read. */
function browserProfiles(folder, readFile) {
  let state = null;
  try { state = JSON.parse(readFile(path.join(folder, 'Local State'))); } catch (_) { return []; }
  const cache = state && state.profile && state.profile.info_cache;
  if (!cache || typeof cache !== 'object') return [];
  return Object.entries(cache)
    .filter(([, v]) => v && typeof v === 'object' && v.is_ephemeral !== true && typeof v.user_name === 'string' && v.user_name.trim())
    .map(([dir, v]) => ({ dir, name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : dir, email: v.user_name.trim() }));
}

/**
 * How a sign-in for `email` opens here: `{ argv, where, private }`, the page's address to go after argv; or null, for
 * a sign-in that opens as before. The profile signed in to the account (compared ignoring case), unless a private
 * window is asked for; else a private window. On Linux, only with a display. Nothing to steer without an account, but
 * for a private window.
 * @param {{ email?: string, privateWindow?: boolean, platform?: string, env?: object, home?: string,
 *   run?: (cmd: string, args: string[]) => Promise<string>, readFile?: (p: string) => string, exists?: (p: string) => boolean }} o
 */
async function planOpening({ email, privateWindow = false, platform = process.platform, env = process.env, home = os.homedir(), run = runOut, readFile = readUtf8, exists = fs.existsSync } = {}) {
  const want = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!want && !privateWindow) return null;
  let b = null;
  if (platform === 'linux') {
    if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
    b = await linuxBrowser({ env, home, run, readFile, exists });
  } else if (platform === 'darwin') b = await macBrowser({ home, run });
  if (!b) return null;
  const match = !privateWindow && want && b.profiles ? browserProfiles(b.profiles, readFile).find((p) => p.email.toLowerCase() === want) : null;
  if (match) return { argv: [...b.prefix, '--profile-directory=' + match.dir], where: `${b.kind.name}'s ${match.name} profile`, private: false };
  return { argv: [...b.prefix, b.kind.flag], where: b.kind.where, private: true };
}

/** Whether `url` is a page to open for a sign-in: https, on claude.ai, claude.com or anthropic.com, no user in it. */
function isSignInPage(url) {
  if (typeof url !== 'string' || !url || /\s/.test(url)) return false;
  let u = null;
  try { u = new URL(url); } catch (_) { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && /(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/.test(u.hostname);
}

/** The sign-in folders under `root` a window left over a day ago, dropped; any other folder stays. */
function dropStale(root, now = Date.now()) {
  let names = [];
  try { names = fs.readdirSync(root); } catch (_) { return; }
  for (const n of names) {
    if (!n.startsWith(CATCHER_PREFIX)) continue;
    const p = path.join(root, n);
    try { const st = fs.lstatSync(p); if (st.isDirectory() && now - st.mtimeMs > STALE_MS) fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* gone meanwhile */ }
  }
}

/**
 * A sign-in's own folder under `root` (made as needed), the user's alone, with the script BROWSER is set to: it
 * writes the page it is given there, whole (written aside, then moved), and ends. Folders left over a day ago go.
 * @returns {{ dir: string, helper: string }}
 */
function makeCatcher(root) {
  fs.mkdirSync(root, { recursive: true });
  dropStale(root);
  const dir = fs.mkdtempSync(path.join(root, CATCHER_PREFIX));
  fs.chmodSync(dir, 0o700);
  const helper = path.join(dir, 'open-page'), part = path.join(dir, 'page.part'), page = path.join(dir, 'page');
  fs.writeFileSync(helper, '#!/bin/sh\n'
    + '# Agentic Works: hands Claude Code\'s sign-in page to the window that started the sign-in, which opens it (note 205)\n'
    + 'umask 077\n'
    + `printf '%s' "$1" > ${shellQuote(part)} && mv -f ${shellQuote(part)} ${shellQuote(page)}\n`, { mode: 0o700 });
  fs.chmodSync(helper, 0o700);
  return { dir, helper };
}

/** The page the script was last given in `dir`, as given; '' when none yet. */
function caughtPage(dir) {
  try { return fs.readFileSync(path.join(dir, 'page'), 'utf8'); } catch (_) { return ''; }
}

/** A sign-in's folder, dropped; one gone already is fine. */
function dropCatcher(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* gone, or not to be removed */ }
}

/**
 * Starts the browser, apart from this process (its own session, no output), without Electron's switch that runs a
 * program as node. Resolves true once it ends well, or is still running a moment later (a browser that started);
 * false when it can't be started or ends with an error.
 */
function launch(argv, { settleMs = START_SETTLE_MS } = {}) {
  return new Promise((resolve) => {
    const env = Object.assign({}, process.env);
    delete env.ELECTRON_RUN_AS_NODE;
    let settled = false, timer = null, child = null;
    const done = (ok) => { if (settled) return; settled = true; if (timer) clearTimeout(timer); resolve(ok); };
    try { child = spawn(argv[0], argv.slice(1), { detached: true, stdio: 'ignore', env }); } catch (_) { done(false); return; }
    child.once('error', () => done(false));
    child.once('exit', (code) => done(code === 0));
    timer = setTimeout(() => done(true), settleMs);
    child.unref();
  });
}

module.exports = { execArgv, planOpening, isSignInPage, makeCatcher, caughtPage, dropCatcher, launch };
