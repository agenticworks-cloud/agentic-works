'use strict';
// Whose the activity bar's icons are, in a place of Agentic Works' own. The installer's Icons step, which writes a
// company's over VS Code's (vscode-layout in installer/agentic-works-install-helper; note 810, step 6), says the same
// as Agentic Works at a start (activityBarAtStart; note 822), whatever the record, the waiting helper's lock and the
// bar hold. In one thing it is more careful: where Agentic Works has noted nothing yet, it leaves icons that aren't as
// VS Code starts a new place. And what it wrote is no change of the person's to the next start, whatever company file
// that goes by.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const { activityBarAtStart, readChoices, writeChoices, writeLock } = require('../src/companyChoices');
const { state, PINNED, OWN_STATE } = require('./userFolder');

if (spawnSync('python3', ['--version']).error) {
  console.log('installerIcons tests: skip: python3 not installed');
  process.exit(0);
}

const root = path.join(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-installer-icons-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

// Both programs in one python, for speed: argv the installer's helper, src/activity-bar.py and the folder of the homes;
// stdin the lists VS Code keeps, one for each home, and lists only to be read. Prints, for each home, the step's exit
// status and what the bar shows after it, by src/activity-bar.py; and what each program reads in the other lists.
const RUN = `
import contextlib, importlib.util, io, json, os, sqlite3, sys
from importlib.machinery import SourceFileLoader

def load(name, file):
    loader = SourceFileLoader(name, file)
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, loader))
    loader.exec_module(module)
    return module

step, start = load("step", sys.argv[1]), load("start", sys.argv[2])
given = json.load(sys.stdin)
ran = []
for n, entries in enumerate(given["homes"]):
    home = os.path.join(sys.argv[3], str(n))
    os.environ.update(HOME=home, AGENTIC_WORKS_VSCODE_USER_DIR=os.path.join(home, "User"),
                      AGENTIC_WORKS_VSCODE_EXTENSIONS_DIR=os.path.join(home, "extensions"))
    db = os.path.join(home, "User", "profiles", "acme", "globalStorage", "state.vscdb")
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")
    con.executemany("INSERT INTO ItemTable VALUES (?, ?)",
                    [(given["key"], json.dumps(entries)), (given["own"], given["state"])])
    con.commit()
    with contextlib.redirect_stdout(io.StringIO()):
        status = step.main(["--profile", "Acme Works", "vscode-layout"])
    after = con.execute("SELECT value FROM ItemTable WHERE key = ?", (given["key"],)).fetchone()[0]
    con.close()
    ran.append([status, start.shown(json.loads(after))])
print(json.dumps({"ran": ran, "read": [[step.shown_icons(e), start.shown(e)] for e in given["lists"]]}))
`;

const ID = '0123456789abcdef';
const COMPANYS = ['email', 'ai'];
const OLDER = ['ai'];   // the company's before
const NEWER = ['teams'];   // and the one it publishes next
const VSCODES = ['explorer', 'search', 'scm', 'debug', 'extensions', 'ai', 'email'];   // a new place's, with two parts'
const view = (name) => `workbench.view.${{ ai: 'extension.perch', email: 'extension.pigeon' }[name] || name}`;
const listed = (names) => [...names.map(view), 'workbench.view.extension.other'].map((id) => ({ id, pinned: true }));

// Every record and lock that Agentic Works can leave. A choice is noted only once something was written, and no helper
// waits beside one
const notes = [];
const some = (key, value) => (value ? { [key]: value } : {});
for (const written of [COMPANYS, VSCODES, OLDER]) {
  for (const chosen of [COMPANYS, VSCODES, ['search'], []]) {
    notes.push({ chosen: { activityBar: chosen }, written: { activityBar: written } });
  }
}
for (const written of [undefined, COMPANYS, VSCODES, OLDER, []]) {
  for (const lock of [undefined, { expect: VSCODES }, { expect: [] }, { expect: VSCODES, skipped: true }]) {
    notes.push({ chosen: {}, written: some('activityBar', written), ...some('lock', lock) });
  }
}
const cases = [COMPANYS, [...COMPANYS].reverse(), VSCODES, VSCODES.slice(1), OLDER, ['search'], []]
  .flatMap((shows) => notes.map((note) => ({ shows, ...note })));

(async () => {
  const company = (activityBar) => ({ name: 'Acme Works', activityBar });
  const kept = (n, ext) => path.join(dir, String(n), '.config', 'agentic-works', 'own-choices', `${ID}.${ext}`);
  cases.forEach(({ chosen, written, lock }, n) => {
    const home = path.join(dir, String(n));
    const userDir = path.join(home, 'User');
    fs.mkdirSync(path.join(userDir, 'globalStorage'), { recursive: true });
    fs.mkdirSync(path.join(userDir, 'profiles', 'acme', 'globalStorage'), { recursive: true });
    fs.writeFileSync(path.join(userDir, 'globalStorage', 'storage.json'),
      JSON.stringify({ userDataProfiles: [{ location: 'acme', name: 'Acme Works' }] }));
    writeChoices(kept(n, 'json'), { userDir, chosen, written });
    fs.writeFileSync(path.join(home, '.config', 'agentic-works', 'company.json'), JSON.stringify(company(COMPANYS)));
    if (!lock) return;
    writeLock(kept(n, 'lock'), { pid: 4242, wanted: COMPANYS, expect: lock.expect });
    if (!lock.skipped) return;
    const marked = { ...JSON.parse(fs.readFileSync(kept(n, 'lock'), 'utf8')), skipped: true, found: OLDER };
    fs.writeFileSync(kept(n, 'lock'), JSON.stringify(marked));
  });
  const lists = [listed(VSCODES), [...listed(OLDER), ...listed(COMPANYS)], [null, 'x', {}, { id: 7, pinned: true }], [],
    [{ id: view('ai'), pinned: 1 }, { id: view('email') }, { id: view('search'), pinned: false, visible: true }]];
  const env = { ...process.env };
  for (const name of ['AGENTIC_WORKS_COMPANY_FILE', 'AGENTIC_WORKS_TERMINAL_BIN']) delete env[name];
  const input = { key: PINNED, own: OWN_STATE, state: state(ID), homes: cases.map((c) => listed(c.shows)), lists };
  const programs = ['installer/agentic-works-install-helper', 'src/activity-bar.py'].map((f) => path.join(root, f));
  const r = spawnSync('python3', ['-I', '-B', '-c', RUN, ...programs, dir],
    { encoding: 'utf8', env, maxBuffer: 1 << 26, input: JSON.stringify(input) });
  assert.strictEqual(r.status, 0, r.stderr);
  const { ran, read } = JSON.parse(r.stdout);

  // A start of Agentic Works with this record, on a bar that shows `current`: whether it takes that for the person's,
  // and the bars it has a helper write
  const start = async (n, record, current, companys) => {
    const data = structuredClone(record);
    const lockFile = path.join(dir, 'lock');   // a copy, as a start changes it
    fs.rmSync(lockFile, { force: true });
    if (fs.existsSync(kept(n, 'lock'))) fs.copyFileSync(kept(n, 'lock'), lockFile);
    const spawned = [];
    await activityBarAtStart((change) => change(data), company(companys), { read: async () => current, lockFile,
      spawn: (wanted) => { spawned.push(wanted); return 4242; }, alive: async () => false, kill: () => {} });
    return { theirs: Object.hasOwn(data.chosen, 'activityBar'), spawned };
  };
  const count = { theirs: 0, careful: 0, written: 0 };
  for (const [n, { shows, chosen, written, lock }] of cases.entries()) {
    const why = JSON.stringify({ shows, chosen, written, lock });
    const { theirs } = await start(n, { chosen, written }, shows, COMPANYS);
    const noted = Boolean(written.activityBar);
    const careful = !theirs && !noted && ![COMPANYS, VSCODES].some((names) => isDeepStrictEqual(shows, names));
    const record = readChoices(kept(n, 'json'));
    if (theirs || careful) {
      count[theirs ? 'theirs' : 'careful'] += 1;
      assert.deepStrictEqual(ran[n], [2, shows], why);
      assert.deepStrictEqual([record.chosen, record.written], [chosen, written], `its record: ${why}`);
      continue;
    }
    count.written += 1;
    assert.deepStrictEqual(ran[n], [0, COMPANYS], why);
    for (const [companys, spawned] of [[COMPANYS, []], [NEWER, [NEWER]]]) {
      const next = await start(n, record, COMPANYS, companys);
      assert.deepStrictEqual(next, { theirs: false, spawned }, `the next start, by ${companys}: ${why}`);
    }
  }
  assert.ok(count.theirs > 40 && count.careful > 10 && count.written > 40, `some of each: ${JSON.stringify(count)}`);
  assert.deepStrictEqual(read.map(([step]) => step), [VSCODES, ['ai', 'email'], [], [], []]);
  for (const [step, atStart] of read) assert.deepStrictEqual(step, atStart);
  console.log('installerIcons tests passed');
})().catch((err) => { console.error(err); process.exit(1); });
