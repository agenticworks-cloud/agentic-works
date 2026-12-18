'use strict';
// Where a Claude sign-in's page opens (note 205, "Where a sign-in opens"): the system's browser for https pages, the
// browser profile signed in to the account, else a private window; the script Claude Code hands the page to; the
// browser's start. The machine's files and programs are faked for the choice; the script and the start run for real,
// against throwaway folders and harmless programs. No browser is ever started.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const B = require('../src/signInBrowser');

const made = [];
const mk = (where = os.tmpdir()) => { const d = fs.mkdtempSync(path.join(where, 'aw-signin-test-')); made.push(d); return d; };
process.on('exit', () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

// ---- a desktop file's Exec line, as the Desktop Entry spec reads it: field codes and Flatpak's markers dropped
const entry = (exec, rest = '') => `[Desktop Entry]\nName=X\n${exec}\n${rest}`;
assert.deepStrictEqual(B.execArgv(entry('Exec=/usr/bin/google-chrome-stable %U')), ['/usr/bin/google-chrome-stable']);
assert.deepStrictEqual(B.execArgv(entry('Exec=/usr/bin/flatpak run --branch=stable --arch=x86_64 --command=/app/bin/chrome --file-forwarding com.google.Chrome @@u %U @@')),
  ['/usr/bin/flatpak', 'run', '--branch=stable', '--arch=x86_64', '--command=/app/bin/chrome', '--file-forwarding', 'com.google.Chrome'], 'a Flatpak\'s');
assert.deepStrictEqual(B.execArgv(entry('Exec=env BAMF_DESKTOP_FILE_HINT=/var/lib/snapd/desktop/applications/firefox_firefox.desktop /snap/bin/firefox %u')),
  ['env', 'BAMF_DESKTOP_FILE_HINT=/var/lib/snapd/desktop/applications/firefox_firefox.desktop', '/snap/bin/firefox'], 'a snap\'s');
assert.deepStrictEqual(B.execArgv(entry('Exec="/opt/My Browser/browser" --name="a \\"b\\"" 100%% %U')), ['/opt/My Browser/browser', '--name=a "b"', '100%'], 'quoted, escaped, %% for %');
assert.deepStrictEqual(B.execArgv(entry('Exec="/opt/My\\sBrowser/browser" %U')), ['/opt/My Browser/browser'], 'the string escapes read first: \\s, a space');
assert.deepStrictEqual(B.execArgv(entry('Exec=/usr/bin/chromium %U', '[Desktop Action new-private-window]\nExec=/usr/bin/chromium --incognito\n')), ['/usr/bin/chromium'], 'the entry\'s own, not an action\'s');
assert.deepStrictEqual(B.execArgv('[Desktop Action new-window]\nExec=/usr/bin/chromium\n[Desktop Entry]\nExec=/usr/bin/chromium-browser %U\n'), ['/usr/bin/chromium-browser'], 'the entry\'s, wherever it is');
for (const t of ['', '[Desktop Entry]\nName=X\n', entry('Exec='), entry('Exec=%U'), 'Exec=/usr/bin/x\n']) assert.strictEqual(B.execArgv(t), null, JSON.stringify(t));

// ---- a fake machine: its files, by full path, and what its programs print (command and arguments, joined)
const machine = ({ files = {}, prints = {}, env = {} } = {}) => ({
  env: Object.assign({ DISPLAY: ':0' }, env),
  readFile: (p) => { if (!(p in files)) throw Object.assign(new Error('ENOENT ' + p), { code: 'ENOENT' }); return files[p]; },
  exists: (p) => p in files,
  run: async (cmd, args) => { const k = [cmd, ...args].join(' '); return k in prints ? prints[k] : ''; },
});
const plan = (m, o) => B.planOpening(Object.assign({ platform: 'linux', home: '/home/u' }, m, o));
const XDG_MIME = 'xdg-mime query default x-scheme-handler/https', XDG_SETTINGS = 'xdg-settings get default-web-browser';
const localState = (cache) => JSON.stringify({ profile: { info_cache: cache, last_used: 'Profile 3' } });
const CHROME_PROFILES = localState({
  Default: { name: 'Personal', user_name: 'me@example.com', gaia_name: 'Me', is_using_default_name: false },
  'Profile 1': { name: 'Spare', user_name: '', gaia_name: '' },
  'Profile 3': { name: 'Acme', user_name: 'ops@acme.example', gaia_name: 'Ops' },
});
const chrome = (more = {}) => machine({
  prints: { [XDG_MIME]: 'google-chrome.desktop\n' },
  files: Object.assign({ '/usr/share/applications/google-chrome.desktop': entry('Exec=/usr/bin/google-chrome-stable %U'), '/home/u/.config/google-chrome/Local State': CHROME_PROFILES }, more.files),
  env: more.env,
});

(async () => {
  // Chrome on Linux: the profile signed in to the account, compared ignoring case; else incognito
  assert.deepStrictEqual(await plan(chrome(), { email: ' Me@Example.COM ' }), { argv: ['/usr/bin/google-chrome-stable', '--profile-directory=Default'], where: 'Chrome\'s Personal profile', private: false });
  assert.deepStrictEqual(await plan(chrome(), { email: 'ops@acme.example' }), { argv: ['/usr/bin/google-chrome-stable', '--profile-directory=Profile 3'], where: 'Chrome\'s Acme profile', private: false });
  assert.deepStrictEqual(await plan(chrome({ files: { '/home/u/.config/google-chrome/Local State': localState({ 'Profile 2': { name: 'Kim', user_name: 'Kim.Lee@Example.com' } }) } }), { email: 'kim.lee@example.com' }),
    { argv: ['/usr/bin/google-chrome-stable', '--profile-directory=Profile 2'], where: 'Chrome\'s Kim profile', private: false }, 'the profile\'s account in capitals: the same account');
  const INCOGNITO = { argv: ['/usr/bin/google-chrome-stable', '--incognito'], where: 'a Chrome incognito window', private: true };
  assert.deepStrictEqual(await plan(chrome(), { email: 'nobody@example.com' }), INCOGNITO, 'no profile on the account: incognito');
  assert.deepStrictEqual(await plan(chrome(), { email: 'me@example.com', privateWindow: true }), INCOGNITO, 'a private window asked for: incognito, whichever profile matches');
  assert.deepStrictEqual(await plan(chrome(), { privateWindow: true }), INCOGNITO, 'a private window needs no account');
  assert.strictEqual(await plan(chrome(), {}), null, 'no account and no private window: nothing to steer');
  assert.deepStrictEqual(await plan(chrome({ files: { '/home/u/.config/google-chrome/Local State': '{ not json' } }), { email: 'me@example.com' }), INCOGNITO, 'a Local State that can\'t be read: no profile matches');
  assert.deepStrictEqual(await plan(chrome({ files: { '/home/u/.config/google-chrome/Local State': localState({ Default: { name: 'Gone', user_name: 'me@example.com', is_ephemeral: true } }) } }), { email: 'me@example.com' }), INCOGNITO, 'an ephemeral profile is no match');
  assert.deepStrictEqual(await plan(chrome({ files: { '/home/u/.config/google-chrome/Local State': localState({ Default: { user_name: 'me@example.com' } }) } }), { email: 'me@example.com' }),
    { argv: ['/usr/bin/google-chrome-stable', '--profile-directory=Default'], where: 'Chrome\'s Default profile', private: false }, 'a profile with no name is called by its folder');
  // XDG_CONFIG_HOME is where Chrome keeps its profiles, when it is set
  assert.deepStrictEqual(await plan(chrome({ env: { XDG_CONFIG_HOME: '/home/u/cfg' }, files: { '/home/u/cfg/google-chrome/Local State': localState({ 'Profile 9': { name: 'Moved', user_name: 'me@example.com' } }) } }), { email: 'me@example.com' }),
    { argv: ['/usr/bin/google-chrome-stable', '--profile-directory=Profile 9'], where: 'Chrome\'s Moved profile', private: false });
  // the user's own desktop file comes before the system's
  assert.deepStrictEqual((await plan(chrome({ files: { '/home/u/.local/share/applications/google-chrome.desktop': entry('Exec=/opt/chrome/chrome --mine %U') } }), { email: 'nobody@example.com' })).argv, ['/opt/chrome/chrome', '--mine', '--incognito']);
  assert.deepStrictEqual((await plan(chrome({ env: { XDG_DATA_HOME: '/home/u/data' }, files: { '/home/u/data/applications/google-chrome.desktop': entry('Exec=/opt/chrome/chrome %U') } }), { email: 'nobody@example.com' })).argv, ['/opt/chrome/chrome', '--incognito'], 'XDG_DATA_HOME');
  // no display, no browser to start: as before
  assert.strictEqual(await plan(chrome({ env: { DISPLAY: '' } }), { email: 'me@example.com' }), null, 'no display');
  assert.notStrictEqual(await plan(chrome({ env: { DISPLAY: '', WAYLAND_DISPLAY: 'wayland-0' } }), { email: 'me@example.com' }), null, 'Wayland');

  // xdg-mime says nothing: xdg-settings; Firefox, from a snap, private windows only, as its profiles name no account
  const firefox = machine({
    prints: { [XDG_SETTINGS]: 'firefox_firefox.desktop\n' },
    files: { '/var/lib/snapd/desktop/applications/firefox_firefox.desktop': entry('Exec=env BAMF_DESKTOP_FILE_HINT=/var/lib/snapd/desktop/applications/firefox_firefox.desktop /snap/bin/firefox %u') },
    env: { XDG_DATA_DIRS: '/usr/share/gnome:/usr/local/share:/usr/share:/var/lib/snapd/desktop' },
  });
  const FIREFOX_PRIVATE = { argv: ['env', 'BAMF_DESKTOP_FILE_HINT=/var/lib/snapd/desktop/applications/firefox_firefox.desktop', '/snap/bin/firefox', '--private-window'], where: 'a Firefox private window', private: true };
  assert.deepStrictEqual(await plan(firefox, { email: 'me@example.com' }), FIREFOX_PRIVATE);
  // a snap's desktop files are found with no XDG_DATA_DIRS too, as are a Flatpak's
  assert.deepStrictEqual(await plan(Object.assign({}, firefox, { env: { DISPLAY: ':0' } }), { email: 'me@example.com' }), FIREFOX_PRIVATE, 'no XDG_DATA_DIRS');

  // the other browsers: each its own folder of profiles and its own private window
  const one = (id, exec, dir, cache, extra = {}) => machine(Object.assign({ prints: { [XDG_MIME]: id + '\n' }, files: Object.assign({ [dir]: entry('Exec=' + exec), ...(cache ? { [cache]: CHROME_PROFILES } : {}) }) }, extra));
  const cases = [
    ['chromium.desktop', '/usr/bin/chromium %U', '/usr/share/applications/chromium.desktop', '/home/u/.config/chromium/Local State', 'Chromium', '--incognito', 'a Chromium incognito window'],
    ['chromium-browser.desktop', '/usr/bin/chromium-browser %U', '/usr/share/applications/chromium-browser.desktop', '/home/u/.config/chromium/Local State', 'Chromium', '--incognito', 'a Chromium incognito window'],
    ['chromium_chromium.desktop', '/snap/bin/chromium %U', '/var/lib/snapd/desktop/applications/chromium_chromium.desktop', '/home/u/snap/chromium/common/chromium/Local State', 'Chromium', '--incognito', 'a Chromium incognito window'],
    ['org.chromium.Chromium.desktop', '/usr/bin/flatpak run org.chromium.Chromium @@u %U @@', '/var/lib/flatpak/exports/share/applications/org.chromium.Chromium.desktop', '/home/u/.var/app/org.chromium.Chromium/config/chromium/Local State', 'Chromium', '--incognito', 'a Chromium incognito window'],
    ['com.google.Chrome.desktop', '/usr/bin/flatpak run com.google.Chrome @@u %U @@', '/home/u/.local/share/flatpak/exports/share/applications/com.google.Chrome.desktop', '/home/u/.var/app/com.google.Chrome/config/google-chrome/Local State', 'Chrome', '--incognito', 'a Chrome incognito window'],
    ['microsoft-edge.desktop', '/usr/bin/microsoft-edge-stable %U', '/usr/share/applications/microsoft-edge.desktop', '/home/u/.config/microsoft-edge/Local State', 'Edge', '--inprivate', 'an Edge InPrivate window'],
    ['com.microsoft.Edge.desktop', '/usr/bin/flatpak run com.microsoft.Edge @@u %U @@', '/var/lib/flatpak/exports/share/applications/com.microsoft.Edge.desktop', '/home/u/.var/app/com.microsoft.Edge/config/microsoft-edge/Local State', 'Edge', '--inprivate', 'an Edge InPrivate window'],
    ['brave-browser.desktop', '/usr/bin/brave-browser-stable %U', '/usr/share/applications/brave-browser.desktop', '/home/u/.config/BraveSoftware/Brave-Browser/Local State', 'Brave', '--incognito', 'a Brave private window'],
    ['brave_brave.desktop', '/snap/bin/brave %U', '/var/lib/snapd/desktop/applications/brave_brave.desktop', '/home/u/snap/brave/current/.config/BraveSoftware/Brave-Browser/Local State', 'Brave', '--incognito', 'a Brave private window'],
    ['com.brave.Browser.desktop', '/usr/bin/flatpak run com.brave.Browser @@u %U @@', '/var/lib/flatpak/exports/share/applications/com.brave.Browser.desktop', '/home/u/.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser/Local State', 'Brave', '--incognito', 'a Brave private window'],
  ];
  for (const [id, exec, file, cache, name, flag, where] of cases) {
    const m = one(id, exec, file, cache), argv = B.execArgv(entry('Exec=' + exec));
    assert.deepStrictEqual(await plan(m, { email: 'ops@acme.example' }), { argv: [...argv, '--profile-directory=Profile 3'], where: `${name}'s Acme profile`, private: false }, id);
    assert.deepStrictEqual(await plan(m, { email: 'nobody@example.com' }), { argv: [...argv, flag], where, private: true }, id + ', private');
  }
  for (const id of ['firefox.desktop', 'org.mozilla.firefox.desktop', 'firefox-esr.desktop']) {
    const m = one(id, '/usr/bin/firefox %u', '/usr/share/applications/' + id, null);
    assert.deepStrictEqual(await plan(m, { email: 'me@example.com' }), { argv: ['/usr/bin/firefox', '--private-window'], where: 'a Firefox private window', private: true }, id);
  }
  // a browser this doesn't know, a release channel apart, a desktop file not found, or none named: as before
  for (const id of ['org.gnome.Epiphany.desktop', 'google-chrome-beta.desktop', 'opera.desktop', '../google-chrome.desktop', '']) {
    assert.strictEqual(await plan(machine({ prints: { [XDG_MIME]: id }, files: { ['/usr/share/applications/' + id]: entry('Exec=/usr/bin/x %U') } }), { email: 'me@example.com' }), null, JSON.stringify(id));
  }
  assert.strictEqual(await plan(machine({ prints: { [XDG_MIME]: 'google-chrome.desktop' } }), { email: 'me@example.com' }), null, 'no desktop file');
  assert.strictEqual(await plan(machine({ prints: { [XDG_MIME]: 'google-chrome.desktop' }, files: { '/usr/share/applications/google-chrome.desktop': entry('Exec=') } }), { email: 'me@example.com' }), null, 'nothing to run');

  // macOS: LaunchServices' https handler, started with open -n -b, its profiles in Application Support
  const PLIST = '/Users/u/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist';
  const PLUTIL = `plutil -extract LSHandlers json -o - ${PLIST}`;
  const mac = (handlers, files = {}) => machine({ prints: handlers === null ? {} : { [PLUTIL]: JSON.stringify(handlers) }, files, env: { DISPLAY: '' } });
  const macPlan = (m, o) => B.planOpening(Object.assign({ platform: 'darwin', home: '/Users/u' }, m, o));
  const chromeMac = mac([{ LSHandlerContentType: 'public.html', LSHandlerRoleAll: 'com.apple.safari' }, { LSHandlerURLScheme: 'https', LSHandlerRoleAll: 'com.google.chrome', LSHandlerPreferredVersions: { LSHandlerRoleAll: '-' } }],
    { '/Users/u/Library/Application Support/Google/Chrome/Local State': CHROME_PROFILES });
  assert.deepStrictEqual(await macPlan(chromeMac, { email: 'me@example.com' }), { argv: ['open', '-n', '-b', 'com.google.chrome', '--args', '--profile-directory=Default'], where: 'Chrome\'s Personal profile', private: false }, 'no display is needed on macOS');
  assert.deepStrictEqual(await macPlan(chromeMac, { email: 'nobody@example.com' }), { argv: ['open', '-n', '-b', 'com.google.chrome', '--args', '--incognito'], where: 'a Chrome incognito window', private: true });
  const edgeMac = mac([{ LSHandlerURLScheme: 'https', LSHandlerRoleAll: 'com.microsoft.edgemac' }], { '/Users/u/Library/Application Support/Microsoft Edge/Local State': CHROME_PROFILES });
  assert.deepStrictEqual(await macPlan(edgeMac, { email: 'ops@acme.example' }), { argv: ['open', '-n', '-b', 'com.microsoft.edgemac', '--args', '--profile-directory=Profile 3'], where: 'Edge\'s Acme profile', private: false });
  const otherMac = [['org.chromium.chromium', 'Chromium/Local State', 'Chromium'], ['com.brave.browser', 'BraveSoftware/Brave-Browser/Local State', 'Brave']];
  for (const [id, rel, name] of otherMac) {
    const m = mac([{ LSHandlerURLScheme: 'https', LSHandlerRoleAll: id }], { ['/Users/u/Library/Application Support/' + rel]: CHROME_PROFILES });
    assert.deepStrictEqual(await macPlan(m, { email: 'me@example.com' }), { argv: ['open', '-n', '-b', id, '--args', '--profile-directory=Default'], where: `${name}'s Personal profile`, private: false }, id);
  }
  // Safari (or none set, which is Safari), Firefox there, and a plist that can't be read: as before
  for (const m of [mac([{ LSHandlerURLScheme: 'https', LSHandlerRoleAll: 'com.apple.safari' }]), mac([{ LSHandlerURLScheme: 'mailto', LSHandlerRoleAll: 'com.google.chrome' }]), mac([{ LSHandlerURLScheme: 'https', LSHandlerRoleAll: 'org.mozilla.firefox' }]), mac(null), machine({ prints: { [PLUTIL]: 'not json' } })]) {
    assert.strictEqual(await macPlan(m, { email: 'me@example.com' }), null);
  }
  // Windows: as before, whatever the machine would say on Linux or macOS
  assert.strictEqual(await plan(chrome(), { platform: 'win32', email: 'me@example.com' }), null);
  assert.strictEqual(await macPlan(chromeMac, { platform: 'win32', email: 'me@example.com' }), null);

  // ---- the page to open: an https page of Anthropic's, nothing else
  for (const u of ['https://claude.com/cai/oauth/authorize?code=true&client_id=x&redirect_uri=http%3A%2F%2Flocalhost%3A4545%2Fcallback', 'https://claude.ai/oauth/authorize?x=1', 'https://platform.claude.com/oauth/authorize', 'https://console.anthropic.com/oauth/authorize']) assert.strictEqual(B.isSignInPage(u), true, u);
  for (const u of ['http://claude.ai/oauth/authorize', 'https://claude.ai.example.com/', 'https://evilclaude.ai/', 'https://me@claude.ai/', 'file:///etc/passwd', '--incognito', '', 'https://claude.ai/a b', undefined]) assert.strictEqual(B.isSignInPage(u), false, String(u));

  // ---- the script Claude Code hands the page to: it writes the page where the window reads it, as given, and ends
  const root = path.join(mk(), 'Application Support');   // a space in its path, as macOS's has
  const c = B.makeCatcher(root);
  assert.strictEqual(path.dirname(c.dir), root);
  assert.strictEqual(fs.statSync(c.dir).mode & 0o777, 0o700, 'its folder: the user\'s alone');
  assert.strictEqual(fs.statSync(c.helper).mode & 0o777, 0o700, 'its script: the user\'s alone, and run');
  assert.strictEqual(B.caughtPage(c.dir), '', 'nothing handed over yet');
  const tricky = "https://claude.ai/oauth/authorize?a=$(touch " + path.join(c.dir, 'pwned') + ")&b='q'&c=`id`&d=\"x\"";
  execFileSync(c.helper, [tricky]);
  assert.strictEqual(B.caughtPage(c.dir), tricky, 'written as given');
  assert.strictEqual(fs.existsSync(path.join(c.dir, 'pwned')), false, 'no shell reads it');
  execFileSync(c.helper, ['https://claude.ai/second']);
  assert.strictEqual(B.caughtPage(c.dir), 'https://claude.ai/second', 'a second page: the latest');
  B.dropCatcher(c.dir);
  assert.strictEqual(fs.existsSync(c.dir), false, 'dropped');
  assert.doesNotThrow(() => B.dropCatcher(c.dir), 'dropped twice');
  // a folder left a day ago by a window that closed is dropped as the next is made; one of 23 hours ago, a newer one,
  // and others, stay
  const old = B.makeCatcher(root), fresh = B.makeCatcher(root), lately = B.makeCatcher(root), other = path.join(root, 'something-else');
  fs.mkdirSync(other);
  const dayAgo = (Date.now() - 25 * 3600e3) / 1000, hoursAgo = (Date.now() - 23 * 3600e3) / 1000;
  fs.utimesSync(old.dir, dayAgo, dayAgo); fs.utimesSync(other, dayAgo, dayAgo); fs.utimesSync(lately.dir, hoursAgo, hoursAgo);
  const next = B.makeCatcher(root);
  assert.deepStrictEqual([fs.existsSync(old.dir), fs.existsSync(fresh.dir), fs.existsSync(lately.dir), fs.existsSync(other), fs.existsSync(next.dir)], [false, true, true, true, true]);
  // its folder's parent made as needed
  const deep = B.makeCatcher(path.join(mk(), 'a', 'b'));
  assert.ok(fs.existsSync(deep.helper));

  // ---- the browser's start: a program that ends well, or is still running a moment later, started; one that isn't
  // there, or ends with an error, not. Started apart from this process, without Electron's switch to run as node
  const node = (code) => [process.execPath, '-e', code];
  assert.strictEqual(await B.launch(node('process.exit(0)')), true);
  assert.strictEqual(await B.launch(node('process.exit(3)')), false);
  assert.strictEqual(await B.launch(['/nonexistent/aw-browser']), false);
  assert.strictEqual(await B.launch(node('setTimeout(() => {}, 1000)'), { settleMs: 50 }), true, 'still running: a browser that started');
  const out = path.join(mk(), 'env');
  const prev = process.env.ELECTRON_RUN_AS_NODE; process.env.ELECTRON_RUN_AS_NODE = '1';
  try { assert.strictEqual(await B.launch(node(`require('fs').writeFileSync(${JSON.stringify(out)}, process.env.ELECTRON_RUN_AS_NODE || 'unset')`)), true); } finally { if (prev === undefined) delete process.env.ELECTRON_RUN_AS_NODE; else process.env.ELECTRON_RUN_AS_NODE = prev; }
  assert.strictEqual(fs.readFileSync(out, 'utf8'), 'unset');

  console.log('signInBrowser: ok');
})().catch((e) => { console.error(e); process.exit(1); });
