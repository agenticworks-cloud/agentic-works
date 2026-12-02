# The secret check on tool output: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ask before an agent reads a secret store, and keep what the composer's secret check finds in a tool's output
from the agent: in Agents tabs through the Agent SDK's hooks, and in every other Claude Code through entries in
`~/.claude/settings.json` that run a small program.

**Architecture:** One pure module, `toolSecrets.js`, decides everything: what asks, what is withheld or hidden, the
replacement output, and every text. Two thin users call it: a tab's in-process hooks (`claudeAgent.js`) and the
terminal program (`secretHook.js`, copied with its two modules to `~/.local/share/perch/secret-check/`). The host
(`extension.js`) gives each tab its folder's settings, shows the notes, keeps `check.json` for the program, and
installs the program's entries.

**Tech Stack:** Node (CommonJS), the Claude Agent SDK (`^0.3.321`), plain `assert` test scripts.

**Spec:** `docs/notes/112-secret-check-tool-output.md` (approved 2026-12-01; its "Decided in planning" section holds
this plan's rulings).

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when the
work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- Public repository: no company or internal project names, app ids, team names or ids (the controller gives each
  implementer the list); examples and tests use "Acme Works".
- No test source holds a whole key: samples are joined from pieces (`const j = (...p) => p.join('')`), as
  `test/secretCheck.test.js` does. Nor a whole placeholder: build `[secret hidden: <rule name>]` from pieces too
  (`const PH = (n) => '[secret ' + 'hidden: ' + n + ']'`), so an agent editing the test later is not refused.
- A found value is never printed, logged, stored, sent to the page, written to a file or put in an event. Only its
  SHA-256 (`sha256Hex`) is kept, host-side, to offer **Not a secret**; a tab keeps the values in memory only until the
  tool's result has been compared (Task 5).
- `secretCheck.js` stays standalone (it is written into the page's script): no `require`, nothing from outside itself.
  `toolSecrets.js` requires only `./secretCheck`; `secretHook.js` only `./toolSecrets` and node's own modules: the
  three are copied alone.
- The user's own entries in `~/.claude/settings.json` are never changed or reordered; a file that is not plain JSON is
  left alone (`terminalClaude.readSettings` not `ok`).
- The program lets everything through when it cannot run, and says so when it could not check an output.
- Nothing is installed on Windows (`process.platform === 'win32'`); a tab's own hooks run everywhere.
- Every new `test/*.test.js` is added to `test:offline` in `parts/agents/package.json`.
- No test and no live check writes the real `~/.claude/settings.json` or `~/.local/share/perch/secret-check/`: a test
  that activates the extension sets `HOME` to a temp folder (and unsets `CLAUDE_CONFIG_DIR`) before the first
  activation, for its whole run; the live checks pass settings through the SDK, never through the user's file.
- Verification: in `parts/agents`, `npm run -s check` and `npm run -s test:offline`; at the root, `make test`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Code that names a credential must not stop the agent.** Strict mode turns every "Secret assignment" match into a
   stopped turn, and today the rule flags `token = jwt.encode(payload, key)`, `password = getpass.getpass()` and
   `api_key = settings.API_KEY`: most files that handle logins. Test in Task 1.
2. **A withheld output keeps its tool's shape**, or Claude Code ignores the replacement and passes the original on
   (tried 2026-12-01): Read's `type` and `file.filePath`, an MCP result's `type: 'text'`, WebFetch's `url`. And in a
   tab, a result that still holds the value is reported as seen. Tests in Tasks 2 and 5, live in Task 8.
3. **Images pass untouched**: a Read of a PNG or an MCP screenshot is base64, which the random-looking rule would
   otherwise hide, breaking the image. Test in Task 2.
4. **Ordinary commands near credential files must not ask**: `ls ~/.ssh`, `ssh -i ~/.ssh/id_ed25519 host`,
   `git add certs/server.pem`, `cat ~/.ssh/id_ed25519.pub`, `openssl x509 -in cert.pem -noout -dates`,
   `cat internal/id_test.go`. Test in Task 2.
5. **A large output, or one with thousands of matches** (a 2 MB log, a JSON dump full of `"password": …`): checked in
   about a second, or reported as not checked; never a silent pass, never past the hook's 10 s. Today 100,000 matches
   take 8 s. Tests in Tasks 1 and 2.

---

### Task 1: The "Secret assignment" rule: more names, no code, linear time

**Files:**
- Modify: `parts/agents/src/secretCheck.js` (the `assignment` entry of `SPECIFIC`, its `RULES` description, `taken`)
- Test: `parts/agents/test/secretCheck.test.js`

**Interfaces:**
- Produces: `findSecrets(text, { ignore })`, same signature and result shape; the rule changes below.

- [ ] **Step 1: Write the failing tests** (a block `// ---- the assignment rule's names, code values and speed (note 112)`)

```js
const V = j('Zq8vN2k', 'Lp4Rt7w');   // 14 characters, not code, not random-looking
for (const key of ['accessToken', 'refreshToken', 'sessionToken', 'authToken', 'idToken', 'bearerToken', 'clientSecret',
  'apiKey', 'api-key', 'x-api-key', 'secretKey', 'secret_key', 'SecretAccessKey', 'AWS_SECRET_ACCESS_KEY',
  'aws_secret_access_key', 'privateKey', 'private_key', 'db_password', 'config.password', '--password'])
  for (const text of [`${key}=${V}`, `"${key}": "${V}"`, `${key}: ${V}`])
    assert.deepStrictEqual(findSecrets(text).map((h) => [h.name, h.value]), [['Secret assignment', V]], text);
// words that only hold the names, and pagination tokens
for (const text of [`tokenizer: ${V}`, `max_tokens: ${V}`, `secretary: ${V}`, `keyboard: ${V}`, `passwordless: ${V}`,
  `NextToken: ${V}`, `"nextPageToken": "${V}"`, `next_page_token=${V}`, `pageToken: ${V}`, `continuation_token: ${V}`,
  `aws_access_key_id = ${V}`, `password_hash: ${V}`])
  assert.ok(!names(text).includes('Secret assignment'), text);
// code, not a value: a call, a dotted name, a name and ;
for (const text of ['token = jwt.encode(payload, key)', 'password = getpass.getpass()', 'token = request.headers.get("Authorization")',
  'secret = self._load_secret(name)', 'let password = req.body.password;', 'api_key = settings.API_KEY', 'pwd: resolve(__dirname)',
  'password = userInput;'])
  assert.deepStrictEqual(names(text), [], 'code: ' + text);
assert.deepStrictEqual(names('password = "' + j('settings.', 'API_KEY') + '"'), ['Secret assignment'], 'quoted, it is a value');
// Review Focus 5: many matches cost the length of the text, not its square
const t0 = Date.now(), many = findSecrets('password: '.repeat(200000));
assert.ok(many.length > 90000 && Date.now() - t0 < 2000, `${many.length} matches in ${Date.now() - t0} ms`);
```

- [ ] **Step 2: Run** `node test/secretCheck.test.js` — Expected: FAIL on `accessToken=…`.

- [ ] **Step 3: Implement.** The key part of the `assignment` pattern becomes a prefix of name pieces each ending in
  `_`, `-` or `.` (`(?:[A-Za-z0-9]+[_.-])*`, captured) and then one of: `password`, `passwd`, `pwd`, `secret`, `token`,
  `api[_-]?key`, `apikey`, `(?:access|refresh|session|auth|id|bearer)[_-]?token`, `client[_-]?secret`,
  `secret[_-]?(?:access[_-]?)?key`, `private[_-]?key` (flag `i`). The look-behind stays `(?<![A-Za-z0-9])`, so
  `--password=` still matches; what follows the name (quote, `=` or `:`, the value) is unchanged. Also skipped, besides
  `codeValue`: a `token` whose prefix ends in the piece `next`, `page`, `continuation`, `cursor`, `sync` or `resume`;
  and an unquoted value (no quote just before it) that holds `(`, is a dotted name
  (`/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+[;,)]*$/`) or is a name followed by `;`. `taken` becomes a `Uint8Array`
  of the text's length with one mark per character a rule took, so the overlap test costs the value's length. The
  `assignment` description in `RULES` says the new names and the code exclusions in one sentence.

- [ ] **Step 4: Run** `node test/secretCheck.test.js && node test/page.test.js` — Expected: `secretCheck OK`, the page
  suite OK (every earlier case still passes).

- [ ] **Step 5: Commit** `git commit -m "Secret check: the assignment rule knows more key names, skips code, runs in linear time (note 112)"`

### Task 2: `toolSecrets.js`, the decisions, the replacement and the texts

**Files:**
- Create: `parts/agents/src/toolSecrets.js`
- Test: `parts/agents/test/toolSecrets.test.js` (added to `test:offline`)

**Interfaces:**
- Consumes: `findSecrets`, `sha256Hex`, `RULES` from `./secretCheck`.
- Produces (all exported):
  - `CheckConfig = { enabled: boolean, ignore: string[], commands: string[], allowed: string[] }`; `Found = { rule, name, value }`
  - `askFor(tool, input, cfg) -> null | { decision: 'ask'|'deny', reason: string }`
  - `checkOutput(tool, response, cfg) -> { kind: 'none' } | { kind: 'unchecked', why: 'size' } | { kind: 'withhold'|'hide', found: Found[], where: string[], output: any }` (`found`: distinct values in first-found order; `output`: the replacement)
  - `checkText(text, cfg) -> Array<Found & { start, end }>` (findSecrets with `ignore`, minus values whose `sha256Hex` is in `allowed`)
  - `named(found) -> boolean` (any rule but `random`); `allowHashes(found) -> string[]` (`sha256Hex` of each when there are at most `MAX_ALLOW`, else `[]`)
  - `maskText(text, cfg) -> string`; `whereOf(text, found) -> string[]`; `phrases(found) -> string`
  - `canHide(version: string|undefined) -> boolean`
  - `MIN_HIDE_VERSION = '2.1.321'`, `MAX_CHECK_CHARS = 2000000`, `MAX_WHERE = 5`, `MAX_ALLOW = 20`, `SKIP_TOOLS`, `KEEP_KEYS`, `PLACEHOLDER_RE`
  - `text = { kept, hidden, seen, mayHaveSeen, notReplaced, unhidden, unchecked, agentKept, agentSeen, withheldLine, record, placeholderDeny }`, each `({ found, tool, why }) -> string`

- [ ] **Step 1: Write the failing tests** — `test/toolSecrets.test.js`, header comment naming note 112:

```js
const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const AKIA = j('AKIA', 'IOSFODNN7', 'EXAMPLE'), A2 = j('ASIA', 'Y34FZKBOKMUTVV7A'), RAND = j('Zq8vN2kLp4Rt', 'X7wYb1Hc9Ue3', 'Jm5Gd0Fs6Ka8', 'Qx2T');
const on = { enabled: true, ignore: [], commands: [], allowed: [] }, w = (o) => Object.assign({}, on, o);
const ask = (cmd, cfg = on) => T.askFor('Bash', { command: cmd }, cfg);
for (const [cmd, label] of [
  ['gcloud secrets versions access latest --secret X', 'gcloud secrets versions access'],
  ['gcloud --project p secrets versions access 3 --secret X', 'gcloud secrets versions access'],
  ['FOO=1 gcloud secrets versions access latest --secret X | jq .', 'gcloud secrets versions access'],
  ['aws secretsmanager get-secret-value --secret-id X', 'aws secretsmanager get-secret-value'],
  ['aws ssm get-parameters-by-path --path /x --with-decryption', 'aws ssm get-parameter --with-decryption'],
  ['vault kv get -field=pw secret/x', 'vault kv get'], ['vault read secret/x', 'vault read'],
  ['kubectl -n a get secret db -o yaml', 'kubectl get secret'], ["kubectl get secrets -o jsonpath='{.data}'", 'kubectl get secret'],
  ['az keyvault secret show --name x --vault-name v', 'az keyvault secret show'], ['cd x && op read op://v/i/f', 'op read']])
  assert.deepStrictEqual(ask(cmd), { decision: 'ask', reason: `This reads a secret store (${label}). If you allow it, the agent will see the secret.` }, cmd);
for (const cmd of ['cat ~/.aws/credentials', 'grep token ~/.netrc', 'head -5 ~/.docker/config.json', 'less ~/.ssh/id_ed25519',
  'cat ~/.ssh/id_ed25519_work', 'cat deploy/server-key.pem', 'openssl rsa -in ~/.ssh/id_rsa -text', 'sudo cat /root/.netrc'])
  assert.strictEqual(ask(cmd).decision, 'ask', cmd);
assert.strictEqual(ask('cat ~/.aws/credentials').reason, 'This reads a credential file (~/.aws/credentials). If you allow it, the agent will see what it holds.');
assert.strictEqual(T.askFor('Read', { file_path: '/home/u/.aws/credentials' }, on).decision, 'ask');
// Review Focus 4
for (const cmd of ['ls ~/.ssh', 'ssh -i ~/.ssh/id_ed25519 host', 'scp -i ~/.ssh/id_rsa a b:', 'git add certs/server.pem',
  'cat ~/.ssh/id_ed25519.pub', 'openssl x509 -in cert.pem -noout -dates', 'cat fullchain.pem', 'cat internal/id_test.go',
  'kubectl get secrets', 'gcloud secrets list', 'aws ssm get-parameter --name x', 'echo vault read'])
  assert.strictEqual(ask(cmd), null, cmd);
assert.deepStrictEqual(ask('acme-vault fetch prod', w({ commands: ['acme-vault\\s+fetch'] })),
  { decision: 'ask', reason: 'This matches agents.secretCheck.commands (acme-vault\\s+fetch). If you allow it, the agent will see what it prints.' });
assert.strictEqual(ask('acme-vault fetch prod', w({ commands: ['('] })), null, 'an invalid expression is skipped');
// a placeholder written back is refused; the ellipsis documents use is not a placeholder
const deny = T.text.placeholderDeny({});
assert.deepStrictEqual(T.askFor('Write', { file_path: 'x', content: 'k = ' + PH('Random-looking string') }, on), { decision: 'deny', reason: deny });
assert.strictEqual(T.askFor('Edit', { file_path: 'x', old_string: 'a', new_string: PH('AWS access key') }, on).decision, 'deny');
assert.strictEqual(T.askFor('MultiEdit', { file_path: 'x', edits: [{ old_string: 'a', new_string: PH('JSON Web Token') }] }, on).decision, 'deny');
assert.strictEqual(T.askFor('NotebookEdit', { notebook_path: 'n', new_source: PH('GitHub token') }, on).decision, 'deny');
assert.strictEqual(T.askFor('Bash', { command: "cat > f <<'EOF'\n" + PH('GitHub token') + '\nEOF' }, on).decision, 'deny');
assert.strictEqual(T.askFor('Write', { file_path: 'x', content: 'docs: ' + PH('…') }, on), null);
assert.strictEqual(ask('gcloud secrets versions access latest --secret X', w({ enabled: false })), null, 'off: nothing');

const bash = (out, err = '') => ({ stdout: out, stderr: err, interrupted: false, isImage: false });
const line = (c) => T.text.withheldLine({ found: c.found });
let c = T.checkOutput('Bash', bash(`id ${AKIA}`, 'warning: x'), on);
assert.strictEqual(c.kind, 'withhold'); assert.deepStrictEqual(c.found.map((f) => f.name), ['AWS access key']);
assert.deepStrictEqual(c.output, { stdout: "[Output withheld by Agentic Works' secret check: it held an AWS access key.]", stderr: '', interrupted: false, isImage: false });
// Review Focus 2: the shape stays
const read = { type: 'text', file: { filePath: '/w/.env', content: `A=1\nKEY=${AKIA}\n`, numLines: 2, startLine: 1, totalLines: 2 } };
c = T.checkOutput('Read', read, on);
assert.deepStrictEqual(c.output, { type: 'text', file: { filePath: '/w/.env', content: line(c), numLines: 2, startLine: 1, totalLines: 2 } });
c = T.checkOutput('mcp__acme__fetch', [{ type: 'text', text: `k ${AKIA}` }, { type: 'text', text: 'more' }], on);
assert.deepStrictEqual(c.output, [{ type: 'text', text: line(c) }, { type: 'text', text: '' }]);
c = T.checkOutput('WebFetch', { bytes: 9, code: 200, codeText: 'OK', result: `k ${AKIA}`, durationMs: 5, url: 'https://acme.example/x' }, on);
assert.deepStrictEqual([c.output.url, c.output.codeText, c.output.result], ['https://acme.example/x', 'OK', line(c)]);
c = T.checkOutput('Bash', `plain ${AKIA}`, on); assert.strictEqual(c.output, line(c), 'a plain string becomes the line');
// Review Focus 3: images are neither checked nor changed
assert.deepStrictEqual(T.checkOutput('Read', { type: 'image', file: { base64: RAND.repeat(40), type: 'image/png', originalSize: 1200 } }, on), { kind: 'none' });
assert.deepStrictEqual(T.checkOutput('mcp__acme__shot', [{ type: 'image', data: RAND.repeat(40), mimeType: 'image/png' }], on), { kind: 'none' });
// random-looking strings only: hidden where they are, the shape untouched
c = T.checkOutput('Bash', bash(`blob ${RAND} end`, `again ${RAND}`), on);
assert.strictEqual(c.kind, 'hide');
assert.deepStrictEqual([c.output.stdout, c.output.stderr], [`blob ${PH('Random-looking string')} end`, `again ${PH('Random-looking string')}`]);
assert.deepStrictEqual(T.checkOutput('Bash', bash('hello'), on), { kind: 'none' });
assert.deepStrictEqual(T.checkOutput('Write', { content: AKIA }, on), { kind: 'none' }, 'output that repeats the agent');
assert.deepStrictEqual(T.checkOutput('Bash', bash(AKIA), w({ ignore: ['AKIA[A-Z0-9]{16}'] })), { kind: 'none' });
assert.deepStrictEqual(T.checkOutput('Bash', bash(AKIA), w({ allowed: [sha256Hex(AKIA)] })), { kind: 'none' }, 'Not a secret');
// Review Focus 5
const t0 = Date.now();
assert.deepStrictEqual(T.checkOutput('Bash', bash('x'.repeat(T.MAX_CHECK_CHARS + 1)), on), { kind: 'unchecked', why: 'size' });
c = T.checkOutput('Bash', bash(Array.from({ length: 30000 }, (_, i) => `password: pw${i}x${i * 7919}`).join('\n')), on);
assert.strictEqual(c.kind, 'withhold'); assert.strictEqual(c.where.length, T.MAX_WHERE + 1); assert.match(c.where[T.MAX_WHERE], /^…and \d+ more$/);
assert.deepStrictEqual(T.allowHashes(c.found), [], 'too many to offer Not a secret');
assert.ok(Date.now() - t0 < 3000, `checked in ${Date.now() - t0} ms`);
// versions, phrases, where, masking; no text holds the value
assert.ok(T.canHide('2.1.321') && T.canHide('2.1.333') && T.canHide('2.2.0') && T.canHide('3.0.0'));
assert.ok(!T.canHide('2.1.320') && !T.canHide(undefined) && !T.canHide('x'));
assert.strictEqual(T.phrases([{ rule: 'aws-key' }, { rule: 'jwt' }, { rule: 'aws-key' }, { rule: 'random' }]), 'an AWS access key, a JSON Web Token and a random-looking string');
assert.deepStrictEqual(T.whereOf(`"access_token": "${AKIA}",`, T.checkText(`"access_token": "${AKIA}",`, on)), ['"access_token": "[AWS access key, 20 characters]']);
assert.deepStrictEqual(T.whereOf(`ids ${AKIA} ${A2}`, T.checkText(`ids ${AKIA} ${A2}`, on)),
  ['ids [AWS access key, 20 characters]', 'ids [AWS access key, 20 characters] [AWS access key, 20 characters]'], 'another value before it is masked too');
assert.strictEqual(T.maskText(`key ${AKIA}`, on), 'key [secret: AWS access key]');
for (const k of Object.keys(T.text)) assert.ok(!T.text[k]({ found: [{ rule: 'aws-key', name: 'AWS access key', value: AKIA }], tool: 'Bash', why: 'size' }).includes(AKIA), k);
```

- [ ] **Step 2: Run** `node test/toolSecrets.test.js` — Expected: FAIL (`Cannot find module '../src/toolSecrets'`).

- [ ] **Step 3: Implement** `toolSecrets.js` with exactly these values.

  **Commands.** A Bash command is split at `|`, `;`, `&&`, `||` and newlines; in each segment, leading `NAME=value`
  words and `sudo` are skipped. Secret stores, tried on each segment (the label is what the reason names):

  | Label | Expression |
  |---|---|
  | `gcloud secrets versions access` | `^gcloud\b.*\bsecrets\s+versions\s+access\b` |
  | `aws secretsmanager get-secret-value` | `^aws\b.*\bsecretsmanager\s+get-secret-value\b` |
  | `aws ssm get-parameter --with-decryption` | `^aws\b.*\bssm\s+get-parameters?(?:-by-path)?\b.*--with-decryption\b` |
  | `vault kv get` | `^vault\s+kv\s+get\b` |
  | `vault read` | `^vault\s+read\b` |
  | `kubectl get secret` | `^kubectl\b.*\bget\s+secrets?\b.*(?:-o\|--output)[\s=]*['"]?(?:yaml\|json\|jsonpath\|go-template)` |
  | `az keyvault secret show` | `^az\s+keyvault\s+secret\s+show\b` |
  | `op read` | `^op\s+read\b` |

  Credential files: an argument (quotes stripped) ending in `.netrc`, `.aws/credentials` or `.docker/config.json`; a
  `.pem` whose base name holds `key` (any case); or a base name `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`, alone or
  followed by `_` or `-` and more, never ending `.pub`. Asked when the segment's command is one of
  `cat less more head tail bat strings xxd od hexdump base64 grep egrep fgrep rg awk sed jq yq`, or `openssl` with
  `rsa`, `pkey`, `ec`, `pkcs8` or `pkcs12`; the Read tool asks for such a `file_path`. The reason names the argument as
  written. Then `cfg.commands`: each that compiles, as `new RegExp(x)`, on the whole command. First match wins, in
  that order. A placeholder (`PLACEHOLDER_RE`: `[secret hidden: <a RULES name>]`) in Write's `content`, Edit's
  `new_string`, MultiEdit's `edits[].new_string`, NotebookEdit's `new_source` or a Bash `command` is a `deny`.

  **Output.** `SKIP_TOOLS` = Write, Edit, MultiEdit, NotebookEdit, TodoWrite: `none`. Walk every string in `response`
  (array items and object values, recursively; keys are never touched). Binary payloads are neither checked nor
  changed: a string under `base64`, `data` or `blob` in an object that also has `type`, `mimeType`, `mediaType` or
  `media_type`, and a string under a key shaped like a MIME type (`image/png`). Over `MAX_CHECK_CHARS` in total:
  `unchecked`. Else `checkText` each string; any `named` → `withhold`, else any found → `hide`.
  - `withhold`: the first string that held a found value becomes `text.withheldLine`; every other string becomes
    `''`, except those under `KEEP_KEYS` that held none: `type`, `mode`, `kind`, `status`, `filePath`, `file_path`,
    `path`, `url`, `uri`, `query`, `tool_use_id`, `agentId`, `agentType`, `mimeType`, `mediaType`, `media_type`,
    `codeText`, `resolvedModel`, `staleReadFileStateHint`. Numbers and booleans stay.
  - `hide`: each found value becomes `[secret hidden: <rule name>]` at the places the check found it, then wherever
    else it appears, for up to 100 distinct values. `maskText` does the same with `[secret: <rule name>]`.
  - `where`: `whereOf` over each string that held one, at most `MAX_WHERE` lines, then `…and <n> more`. A line is up
    to 40 characters before the value on its line, other found values in them replaced as below, then
    `[<rule name>, <length> characters]`.

  **Phrases**, by rule id: `vendor-key` "an Anthropic or OpenAI key", `github-token` "a GitHub token", `aws-key` "an
  AWS access key", `slack-token` "a Slack token", `google-key` "a Google API key", `jwt` "a JSON Web Token",
  `private-key` "a private key", `url-password` "a password in an address", `assignment` "a secret assignment",
  `random` "a random-looking string"; each once, in first-found order, joined `a, b and c`.

  **Texts** (`P` = phrases; `failed` = for Bash "a Bash command that failed", else `${tool}, which failed`; `why`:
  `size` "it is over 2,000,000 characters", `error` "the check failed", `time` "Claude Code stopped waiting for it"):

  | Key | Text |
  |---|---|
  | `kept` | `Kept from the agent: ${P}, in the output of ${tool}.` |
  | `hidden` | `Hidden from the agent: ${P}, in the output of ${tool}.` |
  | `seen` | `The agent has seen ${P}, in the output of ${failed}. Treat it as exposed: rotate it.` |
  | `mayHaveSeen` | `The agent may have seen ${P}, in the output of ${tool}: this Claude Code is older than 2.1.321. Treat it as exposed: rotate it.` |
  | `notReplaced` | `The agent has seen ${P}, in the output of ${tool}: Claude Code did not take the secret check's replacement. Treat it as exposed: rotate it.` |
  | `unhidden` | `The output of ${tool} held ${P} that the secret check could not hide; if it is a key, treat it as exposed.` |
  | `unchecked` | `The secret check could not check the output of ${tool}: ${why}.` |
  | `agentKept` | `Agentic Works' secret check kept back ${P} from this output. Do not try to read it another way; if you need it, ask the user.` |
  | `agentSeen` | `This output held ${P}, which the user will rotate. Do not repeat it, use it, or write it anywhere.` |
  | `withheldLine` | `[Output withheld by Agentic Works' secret check: it held ${P}.]` |
  | `record` | `For the record: the secret check stopped your last ${tool} call because its output held ${P}; you were not given that output. Do not print secrets; if you need one, ask the user.` |
  | `placeholderDeny` | `This would write a [secret hidden: …] placeholder, which stands for a value the secret check kept from you. Write around it: change only the lines you need, or ask the user.` |

  The ask reasons: `This reads a secret store (${label}). If you allow it, the agent will see the secret.`;
  `This reads a credential file (${file}). If you allow it, the agent will see what it holds.`;
  `This matches agents.secretCheck.commands (${expr}). If you allow it, the agent will see what it prints.`

- [ ] **Step 4: Run** `node test/toolSecrets.test.js` — Expected: `toolSecrets OK`.

- [ ] **Step 5: Commit** `git commit -m "Secret check: toolSecrets decides what asks and what is kept from the agent (note 112)"`

### Task 3: The terminal program, `secretHook.js`

**Files:**
- Create: `parts/agents/src/secretHook.js`
- Test: `parts/agents/test/secretHook.test.js` (added to `test:offline`)

**Interfaces:**
- Consumes: Task 2's exports, by `require('./toolSecrets')`.
- Produces:
  - `respond(input: object, o: { dir: string, env?: object, ppid?: number, parentOf?: (pid) => number|null }) -> object|null`: the JSON to print, or nothing
  - `configFor(check: object|null, cwd: string) -> CheckConfig`; `versionOf(transcriptPath: string) -> string|undefined`
  - run as a program: reads stdin, prints `respond`'s answer as JSON (nothing for `null`), exits 0 whatever happens.
    Its folder: `process.env.PERCH_SECRET_CHECK_DIR`, else its own (`__dirname`).
- Reads `<dir>/check.json` (written by Task 4's `writeCheck`); writes `<dir>/asked/<session_id>.txt`.

- [ ] **Step 1: Write the failing tests** — each in a fresh `fs.mkdtempSync` folder `dir`; `AKIA`, `RAND` and `PH` as in
  Task 2; `tr` a transcript whose last line holds `"version":"2.1.333"`, `oldTr` one with `"2.1.300"`;
  `putCheck(obj)` writes `obj` as `<dir>/check.json` (Task 4's `writeCheck` does not exist yet):

```js
const pre = (cmd, x) => Object.assign({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: cmd }, tool_use_id: 'u1', transcript_path: tr }, x);
const post = (out, x) => Object.assign({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u2', transcript_path: tr, tool_response: { stdout: out, stderr: '', interrupted: false, isImage: false } }, x);
const fail = (err, x) => Object.assign({ hook_event_name: 'PostToolUseFailure', session_id: 's1', cwd: '/w/a', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'u3', transcript_path: tr, error: err }, x);
const o = { dir, env: {} };
let r = respond(pre('gcloud secrets versions access latest --secret X'), o);
assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'This reads a secret store (gcloud secrets versions access). If you allow it, the agent will see the secret.' });
assert.strictEqual(respond(post(`x ${AKIA}`, { tool_use_id: 'u1' }), o), null, 'the output of an allowed ask passes');
r = respond(post(`x ${AKIA}`), o);
assert.strictEqual(r.continue, false); assert.strictEqual(r.systemMessage, 'Kept from the agent: an AWS access key, in the output of Bash.');
assert.strictEqual(r.hookSpecificOutput.updatedToolOutput.stdout, "[Output withheld by Agentic Works' secret check: it held an AWS access key.]");
r = respond(post(`b ${RAND}`), o);
assert.strictEqual(r.continue, undefined); assert.strictEqual(r.hookSpecificOutput.updatedToolOutput.stdout, 'b ' + PH('Random-looking string'));
r = respond(post(`x ${AKIA}`, { transcript_path: oldTr }), o);
assert.ok(r.systemMessage.startsWith('The agent may have seen an AWS access key')); assert.strictEqual(r.hookSpecificOutput.updatedToolOutput, undefined);
r = respond(fail(`Exit code 1\nValueError: '${AKIA}'`), o);
assert.strictEqual(r.systemMessage, 'The agent has seen an AWS access key, in the output of a Bash command that failed. Treat it as exposed: rotate it.');
assert.strictEqual(r.hookSpecificOutput.additionalContext, 'This output held an AWS access key, which the user will rotate. Do not repeat it, use it, or write it anywhere.');
// a tab's own Claude Code steps aside; a claude its commands start, and a terminal, are checked
const tab = { dir, env: { PERCH_SECRET_CHECK_HOST: '4242' }, ppid: 777, parentOf: (p) => (p === 777 ? 4242 : 1) };
assert.strictEqual(respond(post(`x ${AKIA}`), tab), null);
assert.notStrictEqual(respond(post(`x ${AKIA}`), Object.assign({}, tab, { parentOf: () => 999 })), null, 'a nested claude');
assert.notStrictEqual(respond(post(`x ${AKIA}`), Object.assign({}, tab, { parentOf: () => null })), null, 'parent unknown: checked');
// settings: the innermost folder, else the window; off; the extension gone; no file or a broken one: the defaults
putCheck({ enabled: true, folders: { '/w/a': { enabled: false, ignore: [], commands: [] } } });
assert.strictEqual(respond(post(`x ${AKIA}`), o), null, 'off for the folder');
assert.notStrictEqual(respond(post(`x ${AKIA}`, { cwd: '/w/b' }), o), null, 'another folder: the window\'s');
putCheck({ enabled: true, extension: path.join(dir, 'gone') });
assert.strictEqual(respond(post(`x ${AKIA}`), o), null, 'the extension is gone: nothing done');
// an exception is said, not silent
const bad = post('x'); Object.defineProperty(bad.tool_response, 'stdout', { enumerable: true, get() { throw new Error('boom'); } });
assert.deepStrictEqual(respond(bad, o), { systemMessage: 'The secret check could not check the output of Bash: the check failed.' });
assert.strictEqual(versionOf(tr), '2.1.333');
// through the real program (PERCH_SECRET_CHECK_DIR=dir): the ask's JSON on stdout, exit 0; garbage in: nothing out, exit 0
```

- [ ] **Step 2: Run** `node test/secretHook.test.js` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `secretHook.js`. Order in `respond`: step aside when `env.PERCH_SECRET_CHECK_HOST` is
  set and `parentOf(ppid)` equals it (`parentOf` defaults to `/proc/<pid>/stat`'s field after the closing `)`, else
  `ps -o ppid= -p <pid>`, else `null`); read `check.json` (absent or broken: `null`); `null` when it names an
  `extension` folder that is gone; `configFor` (the innermost folder holding `cwd`, path-wise, else the top level;
  `allowed` always the top level's; no file: on, no exceptions); `enabled` false → `null`. PreToolUse: `askFor`; an
  `ask` appends the `tool_use_id` to `asked/<session_id>.txt` (the id reduced to `[A-Za-z0-9-]`), and files there
  older than 7 days are removed. Post events: `null` for a remembered id; else as below, the version from `versionOf`
  (the last `"version":"x.y.z"` in the file's final 256 KB, else its first 64 KB). Any exception: `{ systemMessage:
  text.unchecked({ tool, why: 'error' }) }`.

  | Event, finding | Answer |
  |---|---|
  | PostToolUse, `withhold`, `canHide` | `continue: false`; `stopReason`, `systemMessage`: `kept`; `updatedToolOutput`: `c.output`; `additionalContext`: `agentKept` |
  | PostToolUse, `withhold`, not `canHide` | `systemMessage`: `mayHaveSeen`; `additionalContext`: `agentSeen` |
  | PostToolUse, `hide`, `canHide` | `systemMessage`: `hidden`; `updatedToolOutput`: `c.output`; `additionalContext`: `agentKept` |
  | PostToolUse, `hide`, not `canHide` | `systemMessage`: `unhidden` |
  | PostToolUse, `unchecked` | `systemMessage`: `unchecked` |
  | PostToolUseFailure, `checkText(error)` `named` | `systemMessage`: `seen`; `additionalContext`: `agentSeen` |
  | PostToolUseFailure, random-looking only | `systemMessage`: `unhidden` |

  (`hookSpecificOutput` always carries its `hookEventName`.)

- [ ] **Step 4: Run** `node test/secretHook.test.js` — Expected: `secretHook OK`.

- [ ] **Step 5: Commit** `git commit -m "Secret check: the program Claude Code runs on each tool call outside the tabs (note 112)"`

### Task 4: Installing the program and its entries

**Files:**
- Create: `parts/agents/src/secretHookInstall.js`
- Modify: `parts/agents/src/terminalClaude.js` (export `writeJson` and `shq`)
- Modify: `agentic-works.json` (`"scripts": { "vscode:uninstall": "node ./parts/agents/src/secretHookInstall.js --uninstall" }`), then `make manifest` regenerates `package.json`
- Test: `parts/agents/test/secretHookInstall.test.js` (added to `test:offline`)

**Interfaces:**
- Consumes: `readSettings`, `writeJson`, `shq` from `./terminalClaude`.
- Produces:
  - `FILES = ['secretHook.js', 'toolSecrets.js', 'secretCheck.js']`
  - `paths(env = process.env) -> { dir, file }`: `dir` = `<home>/.local/share/perch/secret-check`; `file` = `$CLAUDE_CONFIG_DIR/settings.json`, else `<home>/.claude/settings.json`
  - `entryCommand(node, dir) -> string`
  - `entries(node, dir) -> { PreToolUse: [group], PostToolUse: [group], PostToolUseFailure: [group] }`: the three
    matcher groups the test below spells out (`installEntries` appends these; Task 8 passes them to the SDK)
  - `installProgram({ dir, srcDir }) -> void`; `installEntries({ file, node, dir }) -> { ok, changed?, error? }`
  - `uninstall({ file, dir }) -> { ok, error? }`; `writeCheck(dir, data, mine: string[]) -> void` (`data`: `{ extension, enabled, ignore, commands, allowed, folders }`)

- [ ] **Step 1: Write the failing tests** — `tmp` a fresh temp folder; `file` = `<tmp>/claude/settings.json` (its
  folder made); `dir` = `<tmp>/secret-check`; `A` and `B` any folder settings (`{ enabled, ignore, commands }`):

```js
assert.strictEqual(entryCommand('/opt/vs code/node', '/h/.local/share/perch/secret-check'),
  "[ -x '/opt/vs code/node' ] && [ -f '/h/.local/share/perch/secret-check/secretHook.js' ] || exit 0; exec env ELECTRON_RUN_AS_NODE=1 '/opt/vs code/node' '/h/.local/share/perch/secret-check/secretHook.js'");
const hook = (node) => ({ type: 'command', command: entryCommand(node, dir), timeout: 10 });
fs.writeFileSync(file, JSON.stringify({ model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine.sh' }] }] } }));
assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: true });
let s = JSON.parse(fs.readFileSync(file, 'utf8'));
assert.strictEqual(s.model, 'opus'); assert.strictEqual(s.hooks.PreToolUse[0].hooks[0].command, 'mine.sh', 'the user\'s, first and untouched');
assert.deepStrictEqual(s.hooks.PreToolUse[1], { matcher: 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit', hooks: [hook('/n1')] });
assert.deepStrictEqual(s.hooks.PostToolUse, [{ matcher: '*', hooks: [hook('/n1')] }]);
assert.deepStrictEqual(s.hooks.PostToolUseFailure, [{ matcher: '*', hooks: [hook('/n1')] }]);
assert.deepStrictEqual(installEntries({ file, node: '/n1', dir }), { ok: true, changed: false }, 'twice: nothing to do');
installEntries({ file, node: '/n2', dir }); s = JSON.parse(fs.readFileSync(file, 'utf8'));
assert.strictEqual(s.hooks.PreToolUse.length, 2, 'a moved node: still one set'); assert.deepStrictEqual(s.hooks.PreToolUse[1].hooks, [hook('/n2')]);
fs.writeFileSync(file, '{ // mine\n}'); assert.strictEqual(installEntries({ file, node: '/n1', dir }).ok, false);
assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ // mine\n}', 'not plain JSON: left alone, byte for byte');
const none = path.join(tmp, 'no-claude', 'settings.json');
assert.deepStrictEqual(installEntries({ file: none, node: '/n1', dir }), { ok: true, changed: false }); assert.ok(!fs.existsSync(path.dirname(none)), 'no Claude Code folder: nothing made');
// uninstall: ours gone, the user's stay, an event left empty loses its key, the folder is removed
// two windows keep each other's folders; the file is 0600
writeCheck(dir, { extension: '/e', enabled: true, ignore: [], commands: [], allowed: [], folders: { '/w/a': A } }, ['/w/a']);
writeCheck(dir, { extension: '/e', enabled: true, ignore: [], commands: [], allowed: [], folders: { '/w/b': B } }, ['/w/b']);
assert.deepStrictEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8')).folders).sort(), ['/w/a', '/w/b']);
assert.strictEqual(fs.statSync(path.join(dir, 'check.json')).mode & 0o777, 0o600);
// installProgram: the three files; the copy answers an empty PreToolUse with nothing and exit 0
```

- [ ] **Step 2: Run** `node test/secretHookInstall.test.js` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement.** An own hook is one whose `command` includes `/perch/secret-check/secretHook.js`.
  `installEntries` does nothing (`{ ok: true, changed: false }`) when the settings file's folder does not exist; else
  it drops own hooks (and matcher groups left empty) from `PreToolUse`, `PostToolUse` and `PostToolUseFailure`,
  appends the three groups, and writes with `writeJson` only when the result differs. `installProgram` writes each
  file beside its target and renames it over. `writeCheck` keeps the folders of the existing `check.json` that are not
  in `mine`, adds `version: 1`, and writes with mode 0600. Run as `node secretHookInstall.js --uninstall`, it calls
  `uninstall(paths())`.

- [ ] **Step 4: Run** `node test/secretHookInstall.test.js && node test/terminalClaude.test.js && (cd ../.. && node scripts/build-manifest.js --check)` — Expected: both OK, the manifest current.

- [ ] **Step 5: Commit** `git commit -m "Secret check: install the program and its entries in Claude Code's settings (note 112)"`

### Task 5: A tab's own hooks

**Files:**
- Modify: `parts/agents/src/claudeAgent.js` (`_run` options and `env`, `_ask`, `_onMessage` for `init` and `user`, new exported `secretHooks`)
- Test: `parts/agents/test/claudeAgent.test.js`

**Interfaces:**
- Consumes: Task 2's exports.
- Produces:
  - `opts.toolCheck?: { config: () => CheckConfig }`. When given, `_run` sets `options.hooks = secretHooks(this)` and
    `env.PERCH_SECRET_CHECK_HOST = String(process.pid)` (Task 3 steps aside on it).
  - `secretHooks(agent) -> { PreToolUse: [{ matcher: 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit', hooks: [fn] }], PostToolUse: [{ hooks: [fn] }], PostToolUseFailure: [{ hooks: [fn] }] }`
  - the event `{ kind: 'secretFound', outcome: 'withheld'|'heldBack'|'hidden'|'unhidden'|'unchecked'|'notReplaced', tool, rules: string[], names: string[], where: string[], hashes: string[], why?: string }` (`rules`: the rule ids, each once, in first-found order, which Task 7 needs for `text.*` and **Why?**; `names` the same rules' names; `hashes` from `allowHashes`)
  - the permission event gains `reason` when `o.decisionReasonType === 'hook'` (`o.decisionReason`)
  - `agent.ccVersion` (`claude_code_version` from `init`), `agent.asked: Set<id>`, `agent.replaced: Map<id, { tool, found }>`

- [ ] **Step 1: Write the failing tests** — samples and `bash()` as in Task 2; a fake agent
  `a = { opts: { toolCheck: { config: () => on } }, emit: (ev) => seen.push(ev), _stop: async () => { stops.push('stop'); }, ccVersion: '2.1.333', asked: new Set(), replaced: new Map() }`;
  `postInput(resp, id)` the PostToolUse input for Bash, and `post(resp, id)` / `failed(error, id)` calling the
  PostToolUse / PostToolUseFailure hook with `(input, id, { signal })`; `last(seen)` the latest event;
  `pick(ev)` its `kind`, `outcome`, `tool` and `names`:

```js
const h = secretHooks(a);
let r = await h.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'op read op://v/i/f' }, tool_use_id: 'u1' }, 'u1', { signal });
assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'This reads a secret store (op read). If you allow it, the agent will see the secret.' });
assert.deepStrictEqual(await post(bash(`x ${AKIA}`), 'u1'), {}, 'allowed: its output passes');
// Review Focus 2 and background tasks: a success is replaced, never interrupted
r = await post(bash(`x ${AKIA}`), 'u2');
assert.strictEqual(r.continue, false); assert.ok(r.hookSpecificOutput.updatedToolOutput.stdout.startsWith('[Output withheld')); assert.deepStrictEqual(stops, []);
assert.deepStrictEqual(pick(last(seen)), { kind: 'secretFound', outcome: 'withheld', tool: 'Bash', names: ['AWS access key'] });
assert.ok(a.replaced.has('u2'));
a.ccVersion = '2.1.300'; await post(bash(`x ${AKIA}`), 'u3'); assert.deepStrictEqual(stops, ['stop']); assert.strictEqual(last(seen).outcome, 'heldBack');
a.ccVersion = '2.1.333'; await failed(`Exit code 1\n${AKIA}`, 'u4'); assert.strictEqual(stops.length, 2); assert.strictEqual(last(seen).outcome, 'heldBack');
r = await post(bash(`b ${RAND}`), 'u5'); assert.strictEqual(r.continue, undefined); assert.strictEqual(last(seen).outcome, 'hidden');
await failed(`Exit code 1\n${RAND}`, 'u6'); assert.strictEqual(last(seen).outcome, 'unhidden'); assert.strictEqual(stops.length, 2);
a.opts.toolCheck.config = () => { throw new Error('x'); }; assert.deepStrictEqual(await post(bash('y'), 'u7'), {}); assert.strictEqual(last(seen).outcome, 'unchecked');
a.opts.toolCheck.config = () => on; const ac = new AbortController(); ac.abort();
assert.deepStrictEqual(await h.PostToolUse[0].hooks[0](postInput(bash(`x ${AKIA}`), 'u8'), 'u8', { signal: ac.signal }), {}, 'Claude Code stopped waiting: nothing claimed');
assert.deepStrictEqual([last(seen).outcome, last(seen).why], ['unchecked', 'time']);
assert.ok(!JSON.stringify(seen).includes(AKIA), 'no event holds the value');
// the result Claude Code passed on: the replacement, or the value (said as seen); the values are then dropped
P._onMessage.call(a, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u2', content: `x ${AKIA}` }] } });
assert.strictEqual(last(seen).outcome, 'notReplaced'); assert.ok(!a.replaced.has('u2'));
// the start message's version; the card's reason
P._onMessage.call(a, { type: 'system', subtype: 'init', claude_code_version: '2.1.333' }); assert.strictEqual(a.ccVersion, '2.1.333');
// _ask with { decisionReasonType: 'hook', decisionReason: R } emits a permission event with reason R
```

- [ ] **Step 2: Run** `node test/claudeAgent.test.js` — Expected: FAIL (`secretHooks` is not exported).

- [ ] **Step 3: Implement.** The hooks call `toolCheck.config()` on each call. PreToolUse: `askFor`; an `ask` adds the id
  to `asked`. PostToolUse and PostToolUseFailure: `{}` for an id in `asked`; else check, then, if `signal.aborted`,
  emit `unchecked` (`why: 'time'`) and return `{}`; else:

  | Event, finding | Returns | Emits |
  |---|---|---|
  | PostToolUse, `withhold`, `canHide(ccVersion)` | `continue: false`, `stopReason`: `kept`, `updatedToolOutput`: `c.output`, `additionalContext`: `agentKept` | `withheld`; `replaced.set(id, …)` |
  | PostToolUse, `withhold`, not `canHide` | `{}`, after `await this._stop()` | `heldBack` |
  | PostToolUse, `hide`, `canHide` | `updatedToolOutput`: `c.output`, `additionalContext`: `agentKept` | `hidden`; `replaced.set(id, …)` |
  | PostToolUse, `hide`, not `canHide` | `{}` | `unhidden` |
  | PostToolUse, `unchecked` | `{}` | `unchecked` (`why: 'size'`) |
  | PostToolUseFailure, `named` | `{}`, after `await this._stop()` | `heldBack` |
  | PostToolUseFailure, random-looking only | `{}` | `unhidden` |

  An exception in a hook emits `unchecked` (`why: 'error'`) and returns `{}`. In `_onMessage`'s `user` case, a
  `tool_result` whose id is in `replaced`: if its text still holds one of the found values, emit `notReplaced`; delete
  the entry either way. `where` comes from `checkOutput`, or `whereOf` over the error for a failure.

- [ ] **Step 4: Run** `node test/claudeAgent.test.js` — Expected: `claudeAgent OK`.

- [ ] **Step 5: Commit** `git commit -m "Secret check: a Claude tab's own hooks ask, withhold, hide and hold back (note 112)"`

### Task 6: The host keeps `check.json` and the entries

**Files:**
- Modify: `parts/agents/src/extension.js` (`secretConfig`, `secretChanged`, `secretAllow`, `clearSecretExceptions`, `activate`; new `toolCheckConfig`, `secretFiles`), `parts/agents/package.json` (the setting)
- Test: `parts/agents/test/host.test.js` (a temp `HOME`)

**Interfaces:**
- Consumes: Task 4's exports.
- Produces: `secretConfig(folder) -> { enabled, ignore, commands, invalid, allowed }` (`commands` validated as `ignore`
  is; `invalid` names bad expressions of either); `perch.toolCheckConfig(s) -> CheckConfig` for a session's folder;
  `perch.secretFiles({ platform } = {})`.

- [ ] **Step 1: Write the failing tests** (a block `// ---- the secret check for tool output (note 112)`): after
  activation, `check.json` exists with `extension` = `context.extensionPath`, `enabled: true`, a `folders` key for each
  workspace folder; changing `agents.secretCheck.commands` rewrites it; `secretAllow(h)` adds `h` to its `allowed`, and
  Clear Secret-Check Exceptions empties it; with a `~/.claude/` folder, `settings.json` holds the three entries once
  after two activations; without one, no `settings.json` is made; `perch.secretFiles({ platform: 'win32' })` writes
  nothing; a `settings.json` that is not plain JSON is left alone and one information message says
  `~/.claude/settings.json isn't plain JSON, so Agentic Works didn't add the secret check there: Claude Code outside the Agents tabs runs without it.`

- [ ] **Step 2: Run** `node test/host.test.js` — Expected: FAIL.

- [ ] **Step 3: Implement.** `package.json`: `agents.secretCheck.commands`, `array` of `string`, default `[]`, scope
  `resource`, description: "Regular expressions for commands the secret check asks about before an agent runs them,
  as it does for reading a secret store. The question says which expression matched. An invalid expression is
  skipped, with a note in the tab." `secretFiles` runs at activation, from `secretChanged()`, on workspace-folder
  changes, and after `secretAllow` and `clearSecretExceptions`. With `paths()`' folder and settings file, it calls
  `installProgram` (source `__dirname`), `writeCheck` (this window's folders as `mine`) and `installEntries` (node
  `process.execPath`). Failures go to the trace, never thrown; the not-plain-JSON message is shown once per activation.

- [ ] **Step 4: Run** `node test/host.test.js` — Expected: `host OK`.

- [ ] **Step 5: Commit** `git commit -m "Secret check: the extension keeps the program's settings and entries current (note 112)"`

### Task 7: What a tab shows

**Files:**
- Modify: `parts/agents/src/extension.js` (`ensureAgent`, `Session.post`, the `noteAction` handler, the transcript loads)
- Modify: `parts/agents/src/webview.js` (the `permission` card)
- Test: `parts/agents/test/host.test.js`, `parts/agents/test/page.test.js`

**Interfaces:**
- Consumes: Task 5's `secretFound` (texts from its `rules`: `text.kept({ found: ev.rules.map((rule) => ({ rule })), tool: ev.tool })`) and the permission `reason`; Task 2's `text`, `maskText`, `RULES`; Task 6's `toolCheckConfig`.
- Produces: note actions `secretNotSecret:<nid>` and `secretWhy:<nid>`.

- [ ] **Step 1: Write the failing tests.** Host: a Claude tab's agent is made with `toolCheck` (its `config` is
  `toolCheckConfig(s)`). A `secretFound` event becomes a note whose text is `text.kept` (`withheld`, `heldBack`),
  `text.hidden`, `text.unhidden`, `text.unchecked` or `text.notReplaced`, then the `where` lines; `level: 'warn'` for
  `withheld`, `heldBack` and `notReplaced`, none for the rest; actions **Not a secret** (only when `hashes` is not
  empty) and **Why?**. `hashes` never reach `sendEvent` or the history. `withheld` and `heldBack` push `text.record` to
  `s.records`, and the next message carries it. A tab not in view gets `attention` for `withheld`, `heldBack` and
  `notReplaced`. `secretNotSecret:<nid>` calls `secretAllow` for each hash; `secretWhy:<nid>` posts a note with each
  named rule's description. A `tool_result` whose text holds a key is shown with `[secret: AWS access key]`, live and
  from `loadTranscript`. Page: a `permission` event with `reason` shows it in a `.reason` line under the title; one
  without shows none.

- [ ] **Step 2: Run** `node test/host.test.js && node test/page.test.js` — Expected: FAIL.

- [ ] **Step 3: Implement** as tested; the card's reason is set with `textContent`.

- [ ] **Step 4: Run** `npm run -s check && npm run -s test:offline` — Expected: every suite prints its OK line.

- [ ] **Step 5: Commit** `git commit -m "Secret check: a tab's notes, its card's reason, and keys masked in what it shows (note 112)"`

### Task 8: Live checks with the real Claude Code

**Files:**
- Modify: `parts/agents/test/harness.mjs`

**Interfaces:**
- Consumes: `ClaudeAgent` with `toolCheck`; `secretHookInstall` (`installProgram`, `entries`, `writeCheck`); the SDK's `query`.

- [ ] **Step 1: Add the checks**, model `haiku`, each in its own temp `cwd`. AWS's example key is in neither the
  source nor a prompt: the prompt has its base64 (`QUtJQUlPU0ZPRE5ON0VYQU1QTEU=`) and the command decodes it.
  1. A tab: `echo <b64> | base64 -d`: a `secretFound` `withheld`; the session file
     (`~/.claude/projects/*/<session id>.jsonl`) does not hold the key.
  2. A tab: a `python3 -c` that raises with the decoded key: `heldBack`; the session file does not hold it.
  3. A tab: Read a temp file the harness wrote with the decoded key: `withheld`, and no `notReplaced`.
  4. A tab: `gcloud secrets versions access latest --secret x`: a `permission` event whose `reason` begins
     `This reads a secret store`; answered deny.
  5. The program as a terminal gets it: the program installed in a temp folder, `query` with
     `settings: { hooks: entries(process.execPath, <that folder>) }` and no in-process hooks: the tool result is the
     withheld line. Then
     the same with `env.PERCH_SECRET_CHECK_HOST` = this process's pid: the program steps aside and the key comes
     through. If that half fails because Claude Code's process tree differs, report it as a concern: the fallback
     (checking twice) is safe.

  Each failure prints `secret check … FAILED` and counts. The harness deletes the session files these checks made.

- [ ] **Step 2: Run** `node test/harness.mjs` — Expected: the five `secret check: … OK` lines and `ALL OK`.

- [ ] **Step 3: Commit** `git commit -m "Secret check: live checks against the real Claude Code (note 112)"`

### Task 9: Documents, and the plan's end

**Files:**
- Modify: `docs/notes/112-secret-check-tool-output.md`, `parts/agents/docs/notes/110-features.md`, `parts/agents/README.md`, `docs/notes/101-agentic-works.md`
- Delete: `docs/superpowers/plans/2026-12-01-secret-check-tool-output.md`

- [ ] **Step 1:** Note 112 describes what was built: a **Built** section (what, where; rulings made during the build,
  added to "Decided in planning"), the PR number, and the SHA of the last commit that still has this plan
  (`git show <sha>:docs/superpowers/plans/2026-12-01-secret-check-tool-output.md`).
- [ ] **Step 2:** Note 110's Secret check: the assignment row names the new forms and the code it skips; Settings adds
  `agents.secretCheck.commands`; "Not covered" no longer lists a tool's output and links note 112. Its Security and
  privacy lists `~/.claude/settings.json` (three hook entries, own entries only, atomic, a file that isn't plain JSON
  left alone) and `~/.local/share/perch/secret-check/` (the program, `check.json` mode 600, `asked/`). Note 101's
  secret check entry links note 112.
- [ ] **Step 3:** `parts/agents/README.md` links note 112 where it describes the secret check; note 112 links the README.
- [ ] **Step 4:** Delete this plan; run `make test` at the root — Expected: every suite OK.
- [ ] **Step 5: Commit** `git commit -m "Note 112: what was built; the plan is deleted"`
