'use strict';
// Checks the .vsix that `make package` builds. Run it through `make test-package`.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { checkVsix } = require('../scripts/vsix-check');

const root = path.join(__dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'agentic-works.json'), 'utf8'));
const vsix = path.join(root, `agentic-works-${version}.vsix`);
assert.ok(fs.existsSync(vsix), `${path.basename(vsix)} missing: run make package first`);

const files = execFileSync('unzip', ['-Z1', vsix], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
const has = (f) => files.includes(f);

for (const f of [
  'extension/package.json',
  'extension/src/extension.js',
  'extension/parts/agents/src/extension.js',
  // Agentic Works' own skills (a missing skills/ folder would remove them from the home at the next start: no longer
  // shipped), and what VS Code runs after an uninstall (vscode:uninstall)
  'extension/skills/agentic-works-items/SKILL.md',
  'extension/skills/agentic-works-needs-you/SKILL.md',
  'extension/skills/agentic-works-search/SKILL.md',
  'extension/skills/agentic-works-todo/SKILL.md',
  'extension/skills/agentic-works-topic/SKILL.md',
  'extension/src/uninstall.js',
  // the Get started page's step details, read at runtime (src/stepDetails.js)
  'extension/media/getstarted/github.md',
  'extension/media/getstarted/email.md',
  'extension/media/getstarted/claude-company-gateway.md',
  'extension/node_modules/@anthropic-ai/claude-agent-sdk/package.json',
  // licences: Agentic Works' own (vsce renames LICENSE), and the dependencies' that are .md files
  'extension/LICENSE.txt',
  'extension/node_modules/@anthropic-ai/claude-agent-sdk/LICENSE.md',
  'extension/node_modules/ms/license.md',
  'extension/node_modules/qs/LICENSE.md',
  'extension/node_modules/jose/LICENSE.md',
  'extension/node_modules/json-schema-typed/LICENSE.md',
]) assert.ok(has(f), `${f} is in the package`);

const { readParts } = require(path.join(root, 'src', 'parts.js'));
for (const { dir } of readParts(root).filter((p) => fs.existsSync(path.join(p.dir, 'media')))) {
  const part = path.basename(dir);
  assert.ok(files.some((f) => f.startsWith(`extension/parts/${part}/media/`)), `parts/${part}/media is in the package`);
}

const unwanted = [
  /\/test\//, /\/docs\//, /^extension\/parts\/[^/]+\/node_modules\//, /\.vsix$/,
  // the agents' programs: Perch runs the ones inside the vendors' own extensions
  /^extension\/node_modules\/@anthropic-ai\/claude-agent-sdk-/, /^extension\/node_modules\/@openai\/codex-(linux|darwin|win32)-/,
  /^extension\/node_modules\/.*\.map$/, /^extension\/node_modules\/(?!.*\/licen[cs]e[^/]*$).*\.md$/i, /^extension\/node_modules\/.*\/\.github\//,
  /(^|\/)package-lock\.json$/, /(^|\/)\.env$/, /__pycache__\//,
  /^extension\/parts\/[^/]+\/\.gitignore$/, /^extension\/parts\/[^/]+\/\.vscodeignore$/,
  // the repo's own worktrees
  /^extension\/\.worktrees\//,
  // GitHub's own files: the secret scan's workflow
  /^extension\/\.github\//,
  // read by the manifest build only
  /^extension\/\.gitignore$/, /^extension\/agentic-works\.json$/, /^extension\/agentic-works\.contributes\.json$/,
];
const bad = files.filter((f) => unwanted.some((re) => re.test(f)));
assert.deepStrictEqual(bad.slice(0, 20), [], 'files that stay out of the package');

// git ignores some files a .vsix could hold; it may hold only tracked ones, their copies and npm packages (note 910)
assert.deepStrictEqual(checkVsix(vsix, { root }).slice(0, 20), [],
  "files that are neither tracked by git, a copy of one, nor an npm package's");

const mb = fs.statSync(vsix).size / 1048576;
assert.ok(mb < 20, `the package is ${mb.toFixed(1)} MB, over 20 MB`);

console.log('package.test.js passed');
