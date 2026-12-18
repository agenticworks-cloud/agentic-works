'use strict';
// No code builds an old part's folder or short-lived name (note 131). Only src/places.js, which reads the older
// versions' places, names them all; a few files read one kind of older place and may name that kind. Comments count.
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');

const PATTERNS = {
  chirp: /['"`/}]\.chirp\b/,
  jay: /['"`/]\.jay\b/,
  'perch-folder': /(?:cache|share)(?:['"`]\s*,\s*['"`]|\/)perch\b/,
  'kestrel-folder': /cache(?:['"`]\s*,\s*['"`]|\/)kestrel\b/,
  'perch-records': /perch-(?:item-claims|noted-merges|open-tabs|images)/,
  'perch-temp': /tmpdir\(\)\s*,\s*['"`]perch|['"`}]\.perch-/,
  'chirp-files': /chirp-files-/,
  'gannet-search': /gannet-search-/,
  'gannet-partial': /gannet-partial/,
  'gannet-shim': /['"`]gannet-credential['"`]|tmpdir\(\)\s*,\s*`gannet-/,
  'repo-pages': /repo-pages/,
  'email-copies': /agentic-works\/email\b|agentic-works['"`]\s*,\s*['"`]email['"`]/,
  'own-skills-record': /own-skills\.json/,
};

const ALL = Object.keys(PATTERNS);
const ALLOWED = {
  'src/places.js': ALL,
  'parts/agents/src/secretHookInstall.js': ['perch-folder'],
  'parts/agents/src/secretWindows.js': ['perch-folder'],
  'parts/agents/src/itemChats.js': ['perch-records'],
  'parts/agents/src/toolSecrets.js': ['chirp', 'jay', 'repo-pages', 'email-copies'],
  'parts/agents/src/permissions.js': ['chirp', 'jay', 'repo-pages', 'email-copies'],
  'parts/jira/src/auth.js': ['jay'],
  'parts/repos/src/localRepos.js': ['gannet-partial'],
  'parts/repos/src/standalone.js': ['gannet-shim'],
};

// each pattern finds what it is meant to (a string from the code as it was before), and none finds a name that isn't a place
const MUST_MATCH = {
  chirp: "path.join(os.homedir(), '.chirp', 'current.teams')",
  jay: "path.join(home, '.jay/current.jira')",
  'perch-folder': "path.join(home, '.cache', 'perch', 'x')",
  'kestrel-folder': "path.join(os.homedir(), '.cache', 'kestrel', 'pr-origin.log')",
  'perch-records': "path.join(claude, 'perch-open-tabs')",
  'perch-temp': "require('os').tmpdir(), 'perch')",
  'chirp-files': "fs.mkdtempSync(path.join(dir, 'chirp-files-'))",
  'gannet-search': 'path.join(os.tmpdir(), `gannet-search-${process.pid}-${++ignoreFileCount}.ignore`)',
  'gannet-partial': '`${clone}.gannet-partial-${process.pid}`',
  'gannet-shim': "path.join(os.tmpdir(), `gannet-credential-${uid}`)",
  'repo-pages': "path.join(home, '.cache/agentic-works/repo-pages/current-pr.md')",
  'email-copies': "path.join(home, '.cache/agentic-works/email/current.email')",
  'own-skills-record': "const OLD_OWN_RECORD = '.config/agentic-works/own-skills.json';",
};
const MUST_NOT = ['chirp.signIn', 'seanahn.chirp', "'seanahn.perch-audio'", "'Perch'", '/path/to/perch/codeindex/server.py',
  "const OWN_RECORD = '.config/agentic-works/own-skills-2.json';"];
for (const id of ALL) {
  assert.ok(PATTERNS[id].test(MUST_MATCH[id]), `${id}: matches its sample`);
  for (const s of MUST_NOT) assert.ok(!PATTERNS[id].test(s), `${id}: must not match ${s}`);
}

const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
assert.strictEqual(ls.status, 0, `git ls-files failed: ${ls.stderr}`);
const SCANNED = /^(src|parts\/[^/]+\/(src|bin|hooks|codeindex|voice)|parts\/agents\/audio\/src)\/.*\.(js|mjs|py)$/;
const files = ls.stdout.split('\0').filter((f) => SCANNED.test(f));
assert.ok(files.includes('src/places.js') && files.some((f) => f.startsWith('parts/agents/src/')), 'the scan sees the code');

const found = [];
for (const f of files) {
  const allowed = ALLOWED[f] || [];
  fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((line, i) => {
    for (const id of ALL) if (!allowed.includes(id) && PATTERNS[id].test(line)) found.push(`${f}:${i + 1}: ${id}`);
  });
}
assert.deepStrictEqual(found, [], `code names an old place:\n${found.join('\n')}`);
console.log('noOldFolders.test.js ok');
