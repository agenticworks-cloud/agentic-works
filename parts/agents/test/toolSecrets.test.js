'use strict';
// The secret check on what tools return (note 112): which commands ask, which writes are refused, what is withheld or
// hidden in a tool's output and in what shape, and the texts. The samples and placeholders are joined here from pieces,
// so the source holds no whole key a scanner would stop and no whole placeholder the check would refuse to write.
const assert = require('assert');
const T = require('../src/toolSecrets');
const { sha256Hex } = require('../src/secretCheck');
const j = (...p) => p.join('');

const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
const PHH = (n, h) => '[secret ' + 'hidden: ' + n + ', handle ' + h + ']';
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
// ordinary commands near credential files do not ask: the program that uses a key, a public key, a certificate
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
// the handle form is refused as the short one is
assert.deepStrictEqual(T.askFor('Write', { file_path: 'x', content: 'k = ' + PHH('AWS access key', 'k7q2xm') }, on), { decision: 'deny', reason: deny });
assert.strictEqual(T.askFor('Bash', { command: "cat > f <<'EOF'\n" + PHH('GitHub token', 'abcdef') + '\nEOF' }, on).decision, 'deny');
assert.ok(T.PLACEHOLDER_RE.test(PHH('AWS access key', 'k7q2xm')));
assert.ok(!T.PLACEHOLDER_RE.test(PHH('AWS access key', 'K7Q2XM')), 'a handle is lower case');
assert.strictEqual(ask('gcloud secrets versions access latest --secret X', w({ enabled: false })), null, 'off: nothing');

const bash = (out, err = '') => ({ stdout: out, stderr: err, interrupted: false, isImage: false });
const line = (c) => T.text.withheldLine({ found: c.found });
let c = T.checkOutput('Bash', bash(`id ${AKIA}`, 'warning: x'), on);
assert.strictEqual(c.kind, 'withhold'); assert.deepStrictEqual(c.found.map((f) => f.name), ['AWS access key']);
assert.deepStrictEqual(c.output, { stdout: "[Output withheld by Agentic Works' secret check: it held an AWS access key.]", stderr: '', interrupted: false, isImage: false });
// the output keeps its tool's shape, or Claude Code passes the original on
const read = { type: 'text', file: { filePath: '/w/.env', content: `A=1\nKEY=${AKIA}\n`, numLines: 2, startLine: 1, totalLines: 2 } };
c = T.checkOutput('Read', read, on);
assert.deepStrictEqual(c.output, { type: 'text', file: { filePath: '/w/.env', content: line(c), numLines: 2, startLine: 1, totalLines: 2 } });
c = T.checkOutput('mcp__acme__fetch', [{ type: 'text', text: `k ${AKIA}` }, { type: 'text', text: 'more' }], on);
assert.deepStrictEqual(c.output, [{ type: 'text', text: line(c) }, { type: 'text', text: '' }]);
c = T.checkOutput('WebFetch', { bytes: 9, code: 200, codeText: 'OK', result: `k ${AKIA}`, durationMs: 5, url: 'https://acme.example/x' }, on);
assert.deepStrictEqual([c.output.url, c.output.codeText, c.output.result], ['https://acme.example/x', 'OK', line(c)]);
c = T.checkOutput('Bash', `plain ${AKIA}`, on); assert.strictEqual(c.output, line(c), 'a plain string becomes the line');
// images are neither checked nor changed: the random-looking rule would break them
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
// a large output is not checked, and is said to be; thousands of matches are checked quickly
const lines = Array.from({ length: 30000 }, (_, i) => `password: pw${i}x${i * 7919}`), thirty = lines.join('\n');
const t0 = Date.now();
assert.deepStrictEqual(T.checkOutput('Bash', bash('x'.repeat(T.MAX_CHECK_CHARS + 1)), on), { kind: 'unchecked', why: 'size' });
c = T.checkOutput('Bash', bash(thirty), on);
assert.strictEqual(c.kind, 'withhold'); assert.strictEqual(c.where.length, T.MAX_WHERE + 1); assert.match(c.where[T.MAX_WHERE], /^…and \d+ more$/);
assert.strictEqual(c.where[T.MAX_WHERE], '…and 29994 more', '29,999 values (pw0x0 is too short to be one), 5 of them shown');
assert.deepStrictEqual(T.allowMarks(c.found), [], 'too many to offer Not a secret');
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

// ---- what the cases above leave out
// a placeholder is refused before anything asks
assert.strictEqual(ask(`vault read secret/x # ${PH('AWS access key')}`).decision, 'deny');
// a value is hidden wherever else it appears, even where the check alone would pass it (an address)
c = T.checkOutput('Bash', bash(`blob ${RAND}`, `see https://acme.example/${RAND}`), on);
assert.deepStrictEqual([c.kind, c.output.stderr], ['hide', `see https://acme.example/${PH('Random-looking string')}`]);
// past the first 100 distinct values, each is still hidden where the check found it
const many = Array.from({ length: 120 }, (_, i) => RAND.slice(i % 40) + RAND.slice(0, i % 40) + String(i).padStart(3, '0'));
c = T.checkOutput('Bash', bash(many.join(' ')), on);
assert.ok(c.kind === 'hide' && c.found.length === 120 && many.every((v) => !c.output.stdout.includes(v)), 'all 120 hidden');
// withheld: an image beside the value is left whole; a field that names the output is emptied when it holds a value
c = T.checkOutput('mcp__acme__page', [{ type: 'text', text: `k ${AKIA}` }, { type: 'image', data: RAND.repeat(4), mimeType: 'image/png' }], on);
assert.deepStrictEqual(c.output[1], { type: 'image', data: RAND.repeat(4), mimeType: 'image/png' });
c = T.checkOutput('WebFetch', { result: `k ${AKIA} ${RAND}`, url: `https://acme.example/?k=${RAND}` }, on);
assert.deepStrictEqual(c.output, { result: line(c), url: '' });
assert.strictEqual(read.file.content, `A=1\nKEY=${AKIA}\n`, 'the response given is not changed');
// a key that is a binary type holds a payload; a text type, or a file name, as a key is checked
assert.deepStrictEqual(T.checkOutput('mcp__acme__nb', { data: { 'image/png': RAND.repeat(4), 'text/plain': 'ok' } }, on), { kind: 'none' });
assert.strictEqual(T.checkOutput('mcp__acme__nb', { data: { 'text/plain': `k ${AKIA}` } }, on).kind, 'withhold');
assert.strictEqual(T.checkOutput('mcp__acme__files', { 'src/main.js': `k ${AKIA}` }, on).kind, 'withhold');
// off: nothing checked, nothing masked
assert.deepStrictEqual(T.checkOutput('Bash', bash(AKIA), w({ enabled: false })), { kind: 'none' });
assert.strictEqual(T.maskText(`key ${AKIA}`, w({ enabled: false })), `key ${AKIA}`);
// a where line never shows part of a value: one its 40 characters start inside is masked whole; lines stop at MAX_WHERE
assert.strictEqual(T.whereOf(`${RAND} ${AKIA}`, T.checkText(`${RAND} ${AKIA}`, on))[1], '[Random-looking string, 40 characters] [AWS access key, 20 characters]');
const seven = Array.from({ length: 7 }, (_, i) => `password: pw${i}x${i}abcd`).join('\n');
assert.deepStrictEqual(T.whereOf(seven, T.checkText(seven, on)).slice(T.MAX_WHERE), ['…and 2 more']);
assert.deepStrictEqual(T.allowMarks([{ rule: 'aws-key', value: AKIA }, { rule: 'random', value: RAND }, { rule: 'aws-key', value: AKIA }]),
  [{ hash: sha256Hex(AKIA), rule: 'aws-key', length: 20 }, { hash: sha256Hex(RAND), rule: 'random', length: 40 }], 'each distinct value once, with its rule and length (never the value)');
// the phrases and texts, as the program and the tab show them
assert.strictEqual(T.phrases(['vendor-key', 'github-token', 'aws-key', 'slack-token', 'google-key', 'jwt', 'private-key', 'url-password', 'assignment', 'random'].map((rule) => ({ rule }))),
  'an Anthropic or OpenAI key, a GitHub token, an AWS access key, a Slack token, a Google API key, a JSON Web Token, a private key, a password in an address, a secret assignment and a random-looking string');
const aws = [{ rule: 'aws-key' }];
assert.strictEqual(T.text.kept({ found: aws, tool: 'Bash' }), 'Kept from the agent: an AWS access key, in the output of Bash.');
assert.strictEqual(T.text.seen({ found: aws, tool: 'Bash' }), 'The agent has seen an AWS access key, in the output of a Bash command that failed. Treat it as exposed: rotate it.');
assert.strictEqual(T.text.seen({ found: aws, tool: 'WebFetch' }), 'The agent has seen an AWS access key, in the output of WebFetch, which failed. Treat it as exposed: rotate it.');
assert.strictEqual(T.text.mayHaveSeen({ found: aws, tool: 'Bash' }), 'The agent may have seen an AWS access key, in the output of Bash: this Claude Code is older than 2.1.321. Treat it as exposed: rotate it.');
// why it may have: the version (the default), a version not read (no session file), Claude Code no longer waiting
assert.deepStrictEqual(['version', 'unknown', 'time', 'other'].map((why) => T.text.mayHaveSeen({ found: aws, tool: 'Bash', why })), [
  'The agent may have seen an AWS access key, in the output of Bash: this Claude Code is older than 2.1.321. Treat it as exposed: rotate it.',
  "The agent may have seen an AWS access key, in the output of Bash: the secret check could not read this Claude Code's version, so it did not replace the output. Treat it as exposed: rotate it.",
  'The agent may have seen an AWS access key, in the output of Bash: Claude Code stopped waiting for the secret check. Treat it as exposed: rotate it.',
  'The agent may have seen an AWS access key, in the output of Bash: this Claude Code is older than 2.1.321. Treat it as exposed: rotate it.']);
assert.deepStrictEqual(['size', 'error', 'time'].map((why) => T.text.unchecked({ tool: 'Read', why })), ['The secret check could not check the output of Read: it is over 2,000,000 characters.',
  'The secret check could not check the output of Read: the check failed.', 'The secret check could not check the output of Read: Claude Code stopped waiting for it.']);
assert.strictEqual(T.text.hidden({ found: [{ rule: 'random' }], tool: 'Bash' }), 'Hidden from the agent: a random-looking string, in the output of Bash.');
assert.strictEqual(T.text.notReplaced({ found: aws, tool: 'Read' }), "The agent has seen an AWS access key, in the output of Read: Claude Code did not take the secret check's replacement. Treat it as exposed: rotate it.");
assert.strictEqual(T.text.unhidden({ found: [{ rule: 'random' }], tool: 'Bash' }), 'The output of Bash held a random-looking string that the secret check could not hide; if it is a key, treat it as exposed.');
assert.strictEqual(T.text.agentKept({ found: aws }), "Agentic Works' secret check kept back an AWS access key from this output. Do not try to read it another way; if you need it, ask the user.");
assert.strictEqual(T.text.agentSeen({ found: aws }), 'This output held an AWS access key, which the user will rotate. Do not repeat it, use it, or write it anywhere.');
assert.strictEqual(T.text.record({ found: aws, tool: 'Bash' }), 'For the record: the secret check stopped your last Bash call because its output held an AWS access key; you were not given that output. Do not print secrets; if you need one, ask the user.');
assert.strictEqual(T.text.placeholderDeny({}), 'This would write a ' + PH('…') + ' placeholder, which stands for a value the secret check kept from you. Write around it: change only the lines you need, or ask the user.');
// a tab's note (2026-12-03): Why? in place, from the rule ids; Not a secret's line on the note; what the agent is told
// with the user's next message once the user says the value is not a secret; Show with the value gone
const { RULES } = require('../src/secretCheck'), rule = (id) => RULES.find((r) => r.id === id);
assert.strictEqual(T.text.why({ rules: ['aws-key', 'nope', 'random'] }), `AWS access key: ${rule('aws-key').description}\nRandom-looking string: ${rule('random').description}`);
assert.strictEqual(T.text.why({ rules: [] }), 'No rule is named for this note: the secret check could not look at that output.');
assert.strictEqual(T.text.remembered({}), "Remembered: this value won't be kept from the agent again.");
assert.strictEqual(T.text.remembered({ count: 2, told: true }), "Remembered: these values won't be kept from the agent again. The agent will be told with your next message.");
assert.strictEqual(T.text.recordAllowed({ found: aws, tool: 'Bash' }), 'For the record: the secret check stopped your last Bash call because its output held an AWS access key; you were not given that output. The user has since said that value is not a secret: run the Bash call again if you still need its output.');
assert.match(T.text.recordAllowed({ found: aws, tool: 'Bash', count: 2 }), / The user has since said those values are not secrets: run the Bash call again if you still need its output\.$/);
assert.strictEqual(T.text.allowedKept({ tool: 'Read' }), 'For the record: the user has said the value the secret check kept from your Read call is not a secret: run it again if you still need its output.');
assert.strictEqual(T.text.allowedKept({ tool: 'Read', count: 3 }), 'For the record: the user has said the values the secret check kept from your Read call are not secrets: run it again if you still need its output.');
assert.strictEqual(T.text.allowedHidden({ tool: 'Bash' }), 'For the record: the user has said the value the secret check hid in the output of your Bash call is not a secret: run it again if you still need it.');
assert.strictEqual(T.text.allowedHidden({ tool: 'Bash', count: 2 }), 'For the record: the user has said the values the secret check hid in the output of your Bash call are not secrets: run it again if you still need them.');
assert.strictEqual(T.text.gone(), 'The secret check keeps the values it finds in memory only, and no longer has this one.');
assert.strictEqual(T.text.forgotten(), 'The secret check no longer has what it needs to remember that value. Choose Not a secret on the next note that names it.');
// Show's values: each distinct value once, with its rule, in the order found; none past MAX_ALLOW, as for the hashes
const fv = [{ rule: 'aws-key', name: 'AWS access key', value: AKIA, start: 4, end: 24 }, { rule: 'random', name: 'Random-looking string', value: RAND }, { rule: 'aws-key', name: 'AWS access key', value: AKIA }];
assert.deepStrictEqual(T.foundValues(fv), [{ rule: 'aws-key', name: 'AWS access key', value: AKIA }, { rule: 'random', name: 'Random-looking string', value: RAND }]);
assert.deepStrictEqual(T.foundValues(Array.from({ length: T.MAX_ALLOW + 1 }, (_, i) => ({ rule: 'random', name: 'Random-looking string', value: RAND + i }))), [], 'too many to show');
assert.deepStrictEqual([T.foundValues(undefined), T.foundValues([{ rule: 'x', name: 'X' }])], [[], []], 'nothing, or no value');
// at most MAX_SHOW characters of each, and how many more there were; a pair a cut would split is left whole
{
  const long = 'k'.repeat(T.MAX_SHOW + 1234);
  assert.deepStrictEqual(T.foundValues([{ rule: 'random', name: 'Random-looking string', value: long }]), [{ rule: 'random', name: 'Random-looking string', value: 'k'.repeat(T.MAX_SHOW), more: 1234 }]);
  const pair = 'k'.repeat(T.MAX_SHOW - 1) + '\u{1F511}' + 'kk';
  assert.deepStrictEqual(T.foundValues([{ rule: 'random', name: 'R', value: pair }]).map((x) => [x.value.length, x.more]), [[T.MAX_SHOW - 1, 4]], 'the key emoji is not cut in two');
  assert.strictEqual(T.MAX_SHOW, 4000, "the tab's own cut of a tool's result");
}
// ... and a copy of its own: a value found in an output is a slice of it, and kept as one it would keep the whole
// output alive in the tab's memory for as long as the note's values are kept
{
  // (in functions that have returned: a frame still running can hold the output in a register of its own)
  const probe = `const T = require(${JSON.stringify(require.resolve('../src/toolSecrets'))});
    function found() { let big = 'ab'.repeat(32 * 1024 * 1024); big = big.slice(0, big.length - 1) + 'z'; return [{ rule: 'random', name: 'Random-looking string', value: big.slice(1000, 1040) }]; }
    function keep() { return T.foundValues(found()); }
    const kept = keep();
    global.gc(); global.gc();
    process.stdout.write(JSON.stringify({ mb: process.memoryUsage().heapUsed / 1048576, n: kept[0].value.length }));`;
  const r = JSON.parse(require('child_process').execFileSync(process.execPath, ['--expose-gc', '-e', probe], { encoding: 'utf8' }));
  assert.ok(r.n === 40 && r.mb < 32, `the 64 MB output is let go once only the value is kept (${Math.round(r.mb)} MB in use)`);
}
// a hidden output's where lines; the Read tool on a private key and on a .pem named for a key
c = T.checkOutput('Bash', bash(`blob ${RAND} end`, `again ${RAND}`), on);
assert.deepStrictEqual(c.where, ['blob [Random-looking string, 40 characters]', 'again [Random-looking string, 40 characters]']);
for (const p of ['/home/u/.ssh/id_ed25519', '/w/deploy/server-key.pem'])
  assert.deepStrictEqual(T.askFor('Read', { file_path: p }, on), { decision: 'ask', reason: `This reads a credential file (${p}). If you allow it, the agent will see what it holds.` }, p);

// a value the random rule found first and a named rule later counts as the named rule's: the output is withheld
c = T.checkOutput('Bash', bash(`id ${RAND}\npassword: ${RAND}\nuser_pw_hint: hunter2`), on);
assert.deepStrictEqual([c.kind, c.found.map((f) => f.rule), c.output.stdout], ['withhold', ['assignment'], line(c)]);
assert.deepStrictEqual(T.checkOutput('Bash', bash(`id ${RAND}`, `password: ${RAND}`), on).found.map((f) => f.rule), ['assignment'], 'across strings too');
// payloads in Claude Code's own shapes (Read's PDF, a notebook cell's image) are neither checked nor counted toward the size
const B64 = Buffer.from(Uint8Array.from({ length: 3000 }, (_, i) => (i * 2654435761) >>> 24)).toString('base64');
assert.strictEqual(T.checkOutput('Bash', bash(B64), on).kind, 'hide', 'the sample payload, as text, is random-looking');
assert.deepStrictEqual(T.checkOutput('Read', { type: 'pdf', file: { filePath: '/w/a.pdf', base64: B64, originalSize: 3000 } }, on), { kind: 'none' });
assert.deepStrictEqual(T.checkOutput('Read', { type: 'pdf', file: { filePath: '/w/b.pdf', base64: 'QUJD'.repeat(T.MAX_CHECK_CHARS / 4 + 1), originalSize: 1 } }, on), { kind: 'none' }, 'none, not unchecked');
const cell = { cellType: 'code', source: 'plot()', execution_count: 1, cell_id: 'c1', language: 'python',
  outputs: [{ output_type: 'display_data', text: '<Figure>', image: { image_data: B64, media_type: 'image/png' } }] };
assert.deepStrictEqual(T.checkOutput('Read', { type: 'notebook', file: { filePath: '/w/a.ipynb', cells: [cell] } }, on), { kind: 'none' });
// data is a payload only beside a binary type; text under data, or under an application/json key, is checked
for (const [label, r] of [['data beside type message', [{ type: 'message', data: `key ${AKIA}` }]],
  ['data beside text/plain', { type: 'text', media_type: 'text/plain', data: `key ${AKIA}` }], ['an application/json key', { 'application/json': `key ${AKIA}` }]])
  assert.strictEqual(T.checkOutput('mcp__acme__x', r, on).kind, 'withhold', label);
// every found value, not only the first 100, is compared with a kept field and with a where line's 40 characters
c = T.checkOutput('WebFetch', { result: `${many.join(' ')} ${AKIA}`, url: `https://acme.example/?k=${many[110]}` }, on);
assert.deepStrictEqual([c.kind, c.output.url], ['withhold', '']);
c = T.checkOutput('Bash', bash(`https://acme.example/${many[110]} ${AKIA}`, many.join(' ')), on);
assert.strictEqual(c.where[0], '[Random-looking string, 43 characters] [AWS access key, 20 characters]');
// a background job, a subshell or a group, a command named by its path: each part still asks; a redirection's & splits nothing
for (const [cmd, label] of [['sleep 1 & vault read secret/x', 'vault read'], ['(vault read secret/x)', 'vault read'], ['{ vault read secret/x; }', 'vault read'],
  ['/usr/local/bin/vault read secret/x', 'vault read']])
  assert.deepStrictEqual(ask(cmd), { decision: 'ask', reason: `This reads a secret store (${label}). If you allow it, the agent will see the secret.` }, cmd);
for (const cmd of ['/bin/cat ~/.aws/credentials', 'cat ~/.aws/credentials 2>&1 | head', 'cat 2>&1 ~/.aws/credentials', '(cat ~/.aws/credentials)'])
  assert.deepStrictEqual(ask(cmd), { decision: 'ask', reason: 'This reads a credential file (~/.aws/credentials). If you allow it, the agent will see what it holds.' }, cmd);

// a NAME=$(…) before a command is one word, $((…)) and a $(…) inside one too, so the command after it still asks (a
// subshell's own parentheses still end a word: the subshell and redirection cases above)
const store = (label) => `This reads a secret store (${label}). If you allow it, the agent will see the secret.`;
for (const [cmd, reason] of [['FOO=$(date) vault read secret/x', store('vault read')],
  ['D=$(pwd) cat ~/.aws/credentials', 'This reads a credential file (~/.aws/credentials). If you allow it, the agent will see what it holds.'],
  ['T=$(<~/.vault-token) vault read secret/x', store('vault read')],
  ['P=$(whoami) aws secretsmanager get-secret-value --secret-id X', store('aws secretsmanager get-secret-value')],
  ['N=$((1+2)) vault read secret/x', store('vault read')], ['X=$(basename $(pwd)) vault read secret/x', store('vault read')]])
  assert.deepStrictEqual(ask(cmd), { decision: 'ask', reason }, cmd);
// a kept field is compared with every value in time that follows the field's length, whatever the values' number and
// lengths: 1,000 values of distinct lengths, 30,000 values, each beside a long url; 10,000 kept urls beside 10,000 values
const longUrl = ('https://acme.example/?q=' + 'pw1x'.repeat(2000)).slice(0, 8000);
const lengths = Array.from({ length: 1000 }, (_, i) => 'password: pw' + i + 'x' + 'k'.repeat(20 + i)).join('\n');   // 24 to 1,025 characters each
const records = lines.slice(0, 10000).map((text, i) => ({ type: 'text', text, url: 'https://acme.example/r/' + i }));
const timed = (f) => { const t = Date.now(), r = f(); return [r, Date.now() - t]; };
let ms;
[c, ms] = timed(() => T.checkOutput('WebFetch', { result: lengths, url: longUrl }, on));
assert.deepStrictEqual([c.kind, c.found.length, c.output.url], ['withhold', 1000, longUrl]);
assert.ok(ms < 500, `1,000 values of distinct lengths checked in ${ms} ms`);
[c, ms] = timed(() => T.checkOutput('WebFetch', { result: thirty, url: longUrl }, on));
assert.deepStrictEqual([c.kind, c.found.length, c.output.url], ['withhold', 29999, longUrl]);
assert.ok(ms < 500, `30,000 values checked in ${ms} ms`);
[c, ms] = timed(() => T.checkOutput('mcp__acme__list', records, on));
assert.deepStrictEqual([c.kind, c.output[2]], ['withhold', { type: 'text', text: '', url: 'https://acme.example/r/2' }]);
assert.ok(ms < 500, `10,000 kept urls checked in ${ms} ms`);
// ... and a kept field is emptied for a value that starts inside the start of another (acme-pw-2222x holds pw-2222x),
// one that ends inside it (zeta-pq-9990 holds eta-pq), and one that is all of the field
c = T.checkOutput('mcp__acme__x', { text: j('password: ', 'acme-pw-1111 secret: ', 'pw-2222x token: ', 'zeta-pq-9999 pwd: ', 'eta-pq'),
  url: 'https://acme.example/?u=' + 'acme-pw-2222x', uri: 'https://acme.example/?u=' + 'zeta-pq-9990', query: 'acme' }, on);
assert.deepStrictEqual(c.output, { text: line(c), url: '', uri: '', query: 'acme' });
assert.deepStrictEqual(T.checkOutput('mcp__acme__x', { text: j('secret: ', 'pw-2222x'), query: 'pw-' + '2222x' }, on).output.query, '');
// holdsAnyOf, which a tab also uses to tell whether Claude Code passed a replaced output on (claudeAgent.js): whether a
// string holds any of the values. abce holds bce, found after the branch toward abcd fails at e. An empty list or an
// empty value holds nothing.
const holds = T.holdsAnyOf(['abcd', 'bce', AKIA]);
assert.deepStrictEqual(['abce', 'abcx', `key ${AKIA}.`, AKIA.slice(1), ''].map(holds), [true, false, true, false, false]);
assert.deepStrictEqual([T.holdsAnyOf([])('abc'), T.holdsAnyOf([''])('abc')], [false, false]);
// a key with a character no media subtype has (a file name with _) is checked, not taken for a binary type
assert.strictEqual(T.checkOutput('mcp__acme__files', { 'model/my_settings.py': "DB_PASSWORD = '" + "acme-pw-2026'" }, on).kind, 'withhold');

// ---- sends (note 112, Sends): an MCP tool that changes something asks when its input holds a secret, or when the
// session has read someone else's text
// note 108's split of MCP tools by the words of their names, which permissions.js takes from here
for (const [tool, kind] of [
  ['mcp__jira__jira_get_issue', 'read'], ['mcp__jira__confluence_get_page', 'read'], ['mcp__ms365__list-chat-messages', 'read'],
  ['mcp__ms365__read-email', 'read'], ['mcp__ms365__read-email-attachment', 'read'], ['mcp__claude_ai_Gmail__search_threads', 'read'],
  ['mcp__ms365__send-chat-message', 'change'], ['mcp__jira__jira_add_comment', 'change'], ['mcp__ms365__respond-email', 'change'],
  ['mcp__claude_ai_Gmail__send_message', 'change'], ['mcp__x__get_or_create_user', 'change'], ['mcp__x__query', 'change'],
  ['mcp__ms365__download-drive-file', 'change'], ['mcp__codebase__codebase_search', null], ['Bash', null], ['WebFetch', null], ['mcp__', null],
  // a camelCase name's words are its humps: getDiagnostics reads, get_createUser changes; a server's name is dropped first
  ['mcp__ide__getDiagnostics', 'read'], ['mcp__ide__executeCode', 'change'], ['mcp__x__listIssues', 'read'], ['mcp__x__getURL', 'read'],
  ['mcp__x__getOrCreateUser', 'change'], ['mcp__x__findAndReplace', 'change'], ['mcp__x__get_createUser', 'change'],
  ['mcp__myServer__myServer_get_x', 'read'], ['mcp__x__XMLGetter', 'change'],
  // an acronym ends before the hump of the word after it: XMLUpdate is xml and update
  ['mcp__x__getXMLUpdate', 'change'], ['mcp__x__getPRMerge', 'change'], ['mcp__x__fetchAPIDelete', 'change'], ['mcp__x__getHTTPResponse', 'read']])
  assert.strictEqual(T.mcpKind(tool), kind, tool);

// where someone else's text came in: any MCP answer but the codebase search's, the web, a Read or Grep of the copies
const at = { home: '/home/u', cwd: '/home/u/work' };
assert.strictEqual(T.outsideSource('mcp__jira__jira_get_issue', { issue_key: 'P-1' }, at), 'jira: jira_get_issue');
assert.strictEqual(T.outsideSource('mcp__jira__jira_update_issue', { issue_key: 'P-1' }, at), 'jira: jira_update_issue', 'a change\'s answer too');
assert.strictEqual(T.outsideSource('mcp__codebase__codebase_search', { query: 'q' }, at), null, 'the repositories, as Read of them');
assert.strictEqual(T.outsideSource('mcp__ide__getDiagnostics', {}, at), null, 'the editor\'s own diagnostics');
assert.strictEqual(T.outsideSource('mcp__ide__executeCode', { code: 'x' }, at), null, 'nor its kernel\'s output, as a command\'s');
// an MCP server's resource, by the server: not the codebase search's or the editor's
assert.strictEqual(T.outsideSource('ReadMcpResourceTool', { server: 'docs', uri: 'docs://a' }, at), 'ReadMcpResourceTool docs');
assert.strictEqual(T.outsideSource('ReadMcpResourceTool', { uri: 'docs://a' }, at), 'ReadMcpResourceTool');
assert.strictEqual(T.outsideSource('ReadMcpResourceTool', { server: 'codebase', uri: 'c://a' }, at), null);
assert.strictEqual(T.outsideSource('ReadMcpResourceTool', { server: 'ide', uri: 'i://a' }, at), null);
assert.strictEqual(T.outsideSource('ListMcpResourcesTool', { server: 'docs' }, at), null, 'names only');
assert.strictEqual(T.outsideSource('WebFetch', { url: 'https://docs.example.com/a?b=c', prompt: 'p' }, at), 'WebFetch docs.example.com');
assert.strictEqual(T.outsideSource('WebFetch', { url: 'not a url' }, at), 'WebFetch');
assert.strictEqual(T.outsideSource('WebSearch', { query: 'q' }, at), 'WebSearch');
for (const [p, label] of [['/home/u/.chirp/current.teams', 'Read ~/.chirp/current.teams'], ['~/.chirp/chats/x.teams', 'Read ~/.chirp/chats/x.teams'],
  ['/home/u/.jay/current.jira', 'Read ~/.jay/current.jira'], ['../.jay/issues/P-1.jira', 'Read ~/.jay/issues/P-1.jira'],
  ['/home/u/.cache/agentic-works/email/current.email', 'Read ~/.cache/agentic-works/email/current.email'],
  ['/home/u/.cache/agentic-works/repo-pages/o/r/pr-1.md', 'Read ~/.cache/agentic-works/repo-pages/o/r/pr-1.md']])
  assert.strictEqual(T.outsideSource('Read', { file_path: p }, at), label, p);
// a Grep brings text in when it answers with lines; by default (files_with_matches) and with count it gives names and
// numbers, as Glob does
const grep = (x) => Object.assign({ pattern: 'x', output_mode: 'content' }, x);
assert.strictEqual(T.outsideSource('Grep', grep({ path: '/home/u/.cache/agentic-works/email' }), at), 'Grep ~/.cache/agentic-works/email');
assert.strictEqual(T.outsideSource('Grep', grep({}), { home: '/home/u', cwd: '/home/u/.chirp' }), 'Grep ~/.chirp', 'no path: the working folder');
for (const mode of [undefined, 'files_with_matches', 'count'])
  assert.strictEqual(T.outsideSource('Grep', grep({ path: '/home/u/.chirp', output_mode: mode }), at), null, String(mode));
// a Grep of a folder that holds a copy searches it too (Claude Code's Grep takes hidden folders): home and its parents
// by what they are, ~/.cache and ~/.cache/agentic-works
for (const [p, label] of [['/home/u', 'Grep ~'], ['~', 'Grep ~'], ['/home/u/', 'Grep ~'], ['/home/u/.cache', 'Grep ~/.cache'],
  ['~/.cache/agentic-works', 'Grep ~/.cache/agentic-works'], ['/home', 'Grep /home'], ['/', 'Grep /'], ['..', 'Grep ~'],
  ['~/../', 'Grep /home'], ['~//.chirp', 'Grep ~/.chirp']])
  assert.strictEqual(T.outsideSource('Grep', grep({ path: p }), at), label, p);
assert.strictEqual(T.outsideSource('Grep', grep({}), { home: '/home/u', cwd: '/home/u' }), 'Grep ~', 'no path, at home');
for (const p of ['/home/u/src', '/home/u/.cache/other', '/home/u/.cachex', '/home/uu', '/other', '/home/u/.cache/agentic-works/repo'])
  assert.strictEqual(T.outsideSource('Grep', grep({ path: p }), at), null, p);
assert.strictEqual(T.outsideSource('Read', { file_path: '/home/u/.cache' }, at), null, 'a Read reads one file: inside a copy only');
for (const [tool, input] of [['Read', { file_path: '/home/u/work/README.md' }], ['Read', { file_path: '/home/u/.chirpy/x' }],
  ['Read', { file_path: '/home/u/.cache/agentic-works/other/x' }], ['Read', { file_path: '/other/.chirp/x' }], ['Grep', { pattern: 'x' }],
  ['Glob', { pattern: '~/.chirp/**' }], ['LS', { path: '/home/u/.chirp' }], ['Bash', { command: 'cat ~/.chirp/current.teams' }],
  ['Read', {}], ['Read', null], ['Agent', { prompt: 'p' }], ['Write', { file_path: '/home/u/.chirp/x', content: 'c' }]])
  assert.strictEqual(T.outsideSource(tool, input, at), null, tool + ' ' + JSON.stringify(input));
assert.strictEqual(T.outsideSource('Read', { file_path: '/home/u/.chirp/x' }, {}), null, 'no home: no copies to name');

// the asks before a send
const sendTo = (input, cfg = on, outside) => T.askFor('mcp__ms365__send-chat-message', input, cfg, outside === undefined ? undefined : { outside });
const SENDS = (what, tool = 'ms365: send-chat-message') => `This sends what looks like ${what} (${tool}). If you allow it, whoever gets it will have it.`;
const AFTER = (src) => `Earlier in this session the agent got text from outside (${src}), and text like that can tell it what to do. Allow this only if you asked for it.`;
assert.deepStrictEqual(sendTo({ chatId: 'c1', message: 'the key is ' + AKIA }), { decision: 'ask', reason: SENDS('an AWS access key'), send: true });
// a placeholder in a change is refused, before anything asks, in words for a send: confluence_update_page would put it
// where the value was
const sendDeny = T.text.placeholderSendDeny({});
assert.strictEqual(sendDeny, 'This would send a ' + PH('…') + ' placeholder, which stands for a value the secret check kept from you, and an update would put it where the value was. Leave it out of what you send, or ask the user.');
assert.deepStrictEqual(T.askFor('mcp__jira__confluence_update_page', { page_id: '1', content: 'k = ' + PH('AWS access key') }, on), { decision: 'deny', reason: sendDeny });
assert.strictEqual(sendTo({ message: { parts: ['a', PH('GitHub token')] } }, on, 'WebSearch').decision, 'deny', 'nested; before the ask');
// written escaped, as Jira's wiki markup and Markdown write a bracket, it is refused too: in a change and in a file
const escaped = PH('AWS access key').replace('[', '\\[').replace(']', '\\]');
assert.strictEqual(sendTo({ message: 'k = ' + escaped }).reason, sendDeny);
assert.deepStrictEqual(T.askFor('Write', { file_path: 'x', content: 'k = ' + escaped }, on), { decision: 'deny', reason: deny });
assert.strictEqual(T.askFor('mcp__jira__jira_search', { jql: PH('AWS access key') }, on), null, 'a read writes nothing');
assert.strictEqual(sendTo({ message: 'docs: ' + PH('…') }), null, 'the ellipsis is not a placeholder');
assert.strictEqual(sendTo({ message: 'k = ' + PHH('AWS access key', 'k7q2xm') }).reason, sendDeny, 'the handle form is refused in a send');
assert.strictEqual(sendTo({ message: PH('AWS access key') }, w({ enabled: false })), null, 'off');
// the refusal alone, which aw-mcp-filter asks of each call it would send on (note 124): no switch, the same words
assert.strictEqual(T.placeholderRefusal('mcp__ms365__send-chat-message', { content: 'see ' + PHH('AWS access key', 'abcdef') }), sendDeny);
assert.strictEqual(T.placeholderRefusal('mcp__ms365__list-chat-messages', { content: 'see ' + PHH('AWS access key', 'abcdef') }), null, 'a read writes nothing');
assert.strictEqual(T.placeholderRefusal('mcp__ms365__send-chat-message', { content: 'see you at 3' }), null);
assert.strictEqual(T.placeholderRefusal('Write', { file_path: 'x', content: 'k = ' + PH('AWS access key') }), deny, 'a file: the words for a write');
assert.strictEqual(T.placeholderRefusal('mcp__ms365__send-chat-message', 'see ' + PH('AWS access key')), sendDeny, 'arguments that are no object');
assert.strictEqual(T.placeholderRefusal('Write', null), null, 'no input');
assert.deepStrictEqual(T.askFor('mcp__jira__jira_add_comment', { issue_key: 'P-1', body: { parts: [AKIA, 'and ' + A2] } }, on),
  { decision: 'ask', reason: SENDS('an AWS access key', 'jira: jira_add_comment'), send: true }, 'any field, nested; each rule once');
assert.deepStrictEqual(sendTo({ message: 'password: ' + RAND + ' and ' + AKIA }).reason, SENDS('a secret assignment and an AWS access key'));
assert.ok(!sendTo({ message: 'k ' + AKIA }).reason.includes(AKIA), 'the reason holds no value');
assert.strictEqual(sendTo({ chatId: '19:' + RAND + '@thread.v2', message: 'see you at 3' }), null, 'a random-looking id does not ask');
assert.strictEqual(sendTo({ message: 'nothing' }), null);
assert.strictEqual(T.askFor('mcp__x__upload', { file: { mimeType: 'image/png', data: AKIA } }, on), null, 'a binary payload is not checked');
assert.strictEqual(T.askFor('mcp__jira__jira_get_issue', { issue_key: AKIA }, on, { outside: 'jira: jira_get_issue' }), null, 'a read never asks');
assert.strictEqual(T.askFor('mcp__codebase__codebase_search', { query: AKIA }, on, { outside: 'WebSearch' }), null);
assert.strictEqual(sendTo({ message: AKIA }, w({ ignore: ['AKIA[A-Z0-9]+'] })), null, 'ignore applies');
assert.strictEqual(sendTo({ message: AKIA }, w({ allowed: [sha256Hex(AKIA)] })), null, 'Not a secret applies');
assert.strictEqual(sendTo({ message: AKIA }, w({ enabled: false }), 'jira: jira_get_issue'), null, 'off: nothing asks');
assert.deepStrictEqual(sendTo({ chatId: 'c1', message: 'ok' }, on, 'jira: jira_get_issue'), { decision: 'ask', reason: AFTER('jira: jira_get_issue'), send: true });
assert.deepStrictEqual(sendTo({ message: AKIA }, on, 'WebFetch docs.example.com'),
  { decision: 'ask', reason: SENDS('an AWS access key') + ' ' + AFTER('WebFetch docs.example.com'), send: true }, 'both, in one ask');
assert.deepStrictEqual(sendTo({ message: 'x'.repeat(T.MAX_CHECK_CHARS + 1) }),
  { decision: 'ask', reason: 'This sends more than the secret check reads at once (ms365: send-chat-message), so it was not checked for secrets.', send: true });
// the session's mark is asked for only before a change: `outside` may be a function, called then and only then
let marks = 0;
const lazy = () => { marks++; return null; };
T.askFor('Bash', { command: 'ls' }, on, { outside: lazy }); T.askFor('mcp__jira__jira_get_issue', {}, on, { outside: lazy });
T.askFor('mcp__jira__jira_add_comment', { body: 'x' }, w({ enabled: false }), { outside: lazy });
assert.strictEqual(marks, 0);
assert.strictEqual(T.askFor('mcp__jira__jira_add_comment', { body: 'x' }, on, { outside: lazy }), null); assert.strictEqual(marks, 1);
assert.strictEqual(T.askFor('mcp__jira__jira_add_comment', { body: 'x' }, on, { outside: () => 'jira: jira_get_issue' }).reason, AFTER('jira: jira_get_issue'));
// the other asks are as they were: no `send`, so an allowed read's output passes
assert.deepStrictEqual(Object.keys(ask('op read op://v/i/f')).sort(), ['decision', 'reason']);
assert.deepStrictEqual(Object.keys(T.askFor('Bash', { command: 'op read op://v/i/f' }, on, { outside: 'WebSearch' })).sort(), ['decision', 'reason']);

// a value a window holds (note 123), found as it is: withheld as a named rule's value
{
  const S = j('Zq8vN2kLp4', 'Rt'), hit = (index, start, end) => ({ index, start, end, rule: 'AWS access key', handle: 'k7q2xm' });
  const gone = "[Output withheld by Agentic Works' secret check: it held a value hidden in a copy.]";
  assert.deepStrictEqual(T.outputStrings('Bash', bash('a', 'b'), on), ['a', 'b'], 'walk order');
  assert.strictEqual(T.outputStrings('Bash', bash('a'), w({ enabled: false })), null, 'off');
  assert.strictEqual(T.outputStrings('Write', { content: 'a' }, on), null, 'Write');
  assert.strictEqual(T.outputStrings('Bash', bash('a'.repeat(T.MAX_CHECK_CHARS + 1)), on), null, 'past the size');
  assert.deepStrictEqual(T.outputStrings('Bash', 'plain', on), ['plain']);
  const idx = 0;
  let c = T.checkOutput('Bash', bash('x ' + S), on, [hit(idx, 2, 2 + S.length)]);
  assert.strictEqual(c.kind, 'withhold'); assert.strictEqual(c.output.stdout, gone);
  assert.deepStrictEqual(c.found, [{ rule: 'held', name: 'Value hidden in a copy', value: S }]);
  assert.ok(!JSON.stringify(c.where).includes(S), 'the note names the rule, never the value');
  assert.deepStrictEqual(T.checkOutput('Bash', bash('x ' + AKIA), on, [hit(idx, 2, 2 + AKIA.length)]).found.map((f) => f.rule), ['held'], 'replaces the find it overlaps');
  c = T.checkOutput('Bash', bash(`${AKIA} then ${S}`), on, [hit(idx, AKIA.length + 6, AKIA.length + 6 + S.length)]);
  assert.deepStrictEqual(c.found.map((f) => f.rule), ['aws-key', 'held'], 'a find it does not overlap stays');
  c = T.checkOutput('Bash', bash(`b ${RAND} ${S}`), on, [hit(idx, 3 + RAND.length, 3 + RAND.length + S.length)]);
  assert.deepStrictEqual([c.kind, c.found.map((f) => f.rule)], ['withhold', ['random', 'held']]);
  c = T.checkOutput('Bash', bash('x ' + RAND), on, [hit(idx, 2, 2 + RAND.length)]);
  assert.deepStrictEqual([c.kind, c.found.length, c.found[0].rule], ['withhold', 1, 'held'], 'over a random find: one find, held');
  assert.deepStrictEqual(T.checkOutput('Bash', bash('x ' + S), w({ allowed: [sha256Hex(S)] }), [hit(idx, 2, 2 + S.length)]), { kind: 'none' }, 'Not a secret');
  assert.deepStrictEqual(T.checkOutput('Bash', bash('x ' + S), w({ ignore: ['Zq8v.*'] }), [hit(idx, 2, 2 + S.length)]), { kind: 'none' }, 'ignored');
  assert.strictEqual(T.checkOutput('Bash', bash('x ' + S), w({ ignore: ['('] }), [hit(idx, 2, 2 + S.length)]).kind, 'withhold', 'an invalid expression is skipped');
  assert.deepStrictEqual(T.checkOutput('Bash', bash('x ' + S), on, [hit(9, 0, 3), hit(idx, 5, 2), null, hit('length', 0, 1), hit('constructor', 0, 1), hit('__proto__', 0, 1)]), { kind: 'none' }, 'hits that fit nothing are skipped');
  assert.strictEqual(T.phrases([{ rule: 'held' }]), 'a value hidden in a copy');
  assert.strictEqual(T.text.why({ rules: ['held'] }), 'Value hidden in a copy: a value Agentic Works hid in a copy of an item open in a tab, found in this output as it is.');
}

// aw-mcp-filter in front of a server (note 124): its answers are the filter's to hide, with handles, so the output check
// leaves them as they are; another server's are checked as before. Only what a tool returns is left: a send through it
// still asks, and a placeholder written back is still refused
{
  const S = j('8kZ2/vQx7Lm', 'R4tYp9+Wn3J', 'c6Hb1Fd5Ga0', 'Ue7sXy2');   // a made-up secret, in the shape of the key's own
  const pair = [{ type: 'text', text: `Can you configure the cluster with these keys?\n${AKIA}\n${S}` }];
  const LIST = 'mcp__ms365__list-chat-messages', cfg = w({ filtered: (s) => s === 'ms365' });
  assert.deepStrictEqual(T.checkOutput(LIST, pair, cfg), { kind: 'none' }, 'left to the filter');
  assert.strictEqual(T.outputStrings(LIST, pair, cfg), null, 'nothing for the windows to look in either');
  assert.deepStrictEqual(T.checkOutput(LIST, 'Error: ' + AKIA, cfg), { kind: 'none' }, 'a failed call\'s error too');
  const other = T.checkOutput('mcp__other__read-x', pair, cfg);
  assert.deepStrictEqual([other.kind, JSON.stringify(other.output).includes(AKIA)], ['withhold', false], 'another server: checked');
  assert.deepStrictEqual(T.outputStrings('mcp__other__read-x', pair, cfg), ['text', pair[0].text]);
  assert.strictEqual(T.checkOutput(LIST, pair, on).kind, 'withhold', 'no word on what is filtered: checked');
  // only true from the function counts: a throw, or anything else, and the check runs
  for (const filtered of [() => { throw new Error('no config'); }, () => 'yes', () => 1, true, 'ms365'])
    assert.strictEqual(T.checkOutput(LIST, pair, w({ filtered })).kind, 'withhold', String(filtered));
  // asked of an MCP tool only, by its server's name
  const asked = [], counting = w({ filtered: (s) => { asked.push(s); return true; } });
  assert.strictEqual(T.checkOutput('Bash', bash('x ' + AKIA), counting).kind, 'withhold');
  assert.deepStrictEqual(T.outputStrings('Bash', bash('a'), counting), ['a', '']);
  assert.deepStrictEqual(T.checkOutput('mcp__jira__jira_get_issue', pair, counting), { kind: 'none' });
  assert.deepStrictEqual(asked, ['jira']);
  // a name whose tool part holds another `__` (mcp__a__b__c: server a, or a__b), or starts with one more `_`
  // (mcp__a___b: a, or a_), could be another server's: which one can't be told, so it is checked, and the function
  // isn't asked. A tool ending in `__` is one too
  for (const tool of ['mcp__ms365__list__x', 'mcp__ms365___x', 'mcp__ms365__a__b__c', 'mcp__ms365__x__', 'mcp__ms365___']) {
    assert.strictEqual(T.checkOutput(tool, pair, cfg).kind, 'withhold', tool);
    assert.deepStrictEqual(T.outputStrings(tool, pair, cfg), ['text', pair[0].text], tool);
    assert.strictEqual(T.checkOutput(tool, pair, counting).kind, 'withhold', tool);
    assert.strictEqual(T.filterServerOf(tool), null, tool);
  }
  assert.deepStrictEqual(asked, ['jira'], 'not asked of an ambiguous name');
  // one split only: a server's name of `_`s, a tool ending in one `_`
  assert.deepStrictEqual(T.checkOutput('mcp____x__list', pair, w({ filtered: (s) => s === '__x' })), { kind: 'none' }, 'the server __x');
  assert.deepStrictEqual(T.checkOutput('mcp__ms365__x_', pair, cfg), { kind: 'none' }, 'the tool x_');
  // filterServerOf: the server an MCP tool's output is from, when that can be told; null for any other tool
  assert.deepStrictEqual(['mcp__ms365__list-chat-messages', 'mcp____x__list', 'mcp__ms365__x_', 'Bash', 'mcp__x', 'mcp____', '', null, 7].map(T.filterServerOf),
    ['ms365', '__x', 'ms365', null, null, null, null, null, null]);
  // before a call, as before
  const all = w({ filtered: () => true });
  assert.strictEqual(T.askFor('mcp__ms365__send-chat-message', { chatId: 'c1', message: 'k ' + AKIA }, all).decision, 'ask', 'a send carrying a key asks');
  assert.deepStrictEqual(T.askFor('mcp__ms365__send-chat-message', { chatId: 'c1', message: 'see ' + PH('AWS access key') }, all),
    { decision: 'deny', reason: sendDeny }, 'a placeholder written back is refused');
}

console.log('toolSecrets OK');
