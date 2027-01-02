'use strict';
// The company file loader (src/company.js, copied byte for byte to parts/agents/src/company.js).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { companyFile, readCompany, OWN_SKILL_IDS, HOOK_EVENTS, STEPS_OFF_ALLOWED, TRIM_LEAST } =require('../src/company');

const EXAMPLE = { name: 'Example Co',
  gateway: { name: 'Example Gateway', baseUrls: ['https://ai.example.com/llm-api', 'https://public.example.com/llm-api'],
             keyPage: 'https://ai.example.com/api-access', requiredModel: 'router-auto', env: { ANTHROPIC_MODEL: 'router-auto' },
             keyFiles: ['~/.config/example-gateway/token'], terminal: true },
  mcpServers: [
    { id: 'docs', name: 'Example Docs', about: 'the docs', register: { type: 'http', url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer ${token}' } },
      connect: { kind: 'tokenPage', page: 'https://mcp.example.com/token', check: { method: 'POST', url: 'https://mcp.example.com/mcp', body: 'initialize' } } },
    { id: 'mail', name: 'Example Mail', about: 'mail', register: { type: 'stdio', command: '~/.local/bin/example-mcp', env: { EXAMPLE_ID: '00000000-0000-0000-0000-000000000000' } },
      connect: { kind: 'mcpTool', tool: 'login', args: {}, complete: { complete: true }, doneWhen: { file: '~/.example-token.json' }, check: { mcpTool: 'whoami' } } },
    { id: 'tickets', name: 'Example Tickets', about: 'tickets', register: { type: 'stdio', command: '/opt/t/mcp' },
      connect: { kind: 'command', command: ['~/.local/bin/t-login'], doneWhen: { file: '~/.t/credentials.json' }, check: { command: ['~/.local/bin/t-login', '--status'] } } },
  ] };
const clone = (o) => JSON.parse(JSON.stringify(o));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-company-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
let n = 0;
function read(data) {
  const f = path.join(dir, `c${n++}.json`);
  fs.writeFileSync(f, typeof data === 'string' ? data : JSON.stringify(data));
  return readCompany(f, { home: '/h' });
}
function invalid(data, at) {
  const r = read(data);
  assert.strictEqual(r.ok, false, `${at} should be invalid`);
  assert.strictEqual(r.missing, false);
  assert.ok(r.error.startsWith(at), `${r.error} should start with ${at}`);
}

assert.strictEqual(companyFile({ env: { AGENTIC_WORKS_COMPANY_FILE: '/x/c.json' }, home: '/h' }), '/x/c.json');
assert.strictEqual(companyFile({ env: {}, home: '/h' }), '/h/.config/agentic-works/company.json');
{ // the copy unpacked from the company's location (src/companySource.js, note 822), when there is one
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-company-file-'));
  fs.mkdirSync(path.join(h, '.config', 'agentic-works', 'company'), { recursive: true });
  assert.strictEqual(companyFile({ env: {}, home: h }), path.join(h, '.config', 'agentic-works', 'company.json'), 'a folder without company.json is no copy');
  fs.writeFileSync(path.join(h, '.config', 'agentic-works', 'company', 'company.json'), '{}');
  assert.strictEqual(companyFile({ env: {}, home: h }), path.join(h, '.config', 'agentic-works', 'company', 'company.json'));
  assert.strictEqual(companyFile({ env: { AGENTIC_WORKS_COMPANY_FILE: '/x/c.json' }, home: h }), '/x/c.json');
  fs.rmSync(h, { recursive: true, force: true });
}

const ok = read(EXAMPLE);
assert.strictEqual(ok.ok, true, ok.error);
const c = ok.company;
assert.strictEqual(c.name, 'Example Co');
assert.deepStrictEqual(c.gateway.keyFiles, ['/h/.config/example-gateway/token']);
assert.strictEqual(c.gateway.requiredModel, 'router-auto');
assert.strictEqual(c.gateway.terminal, true);
assert.strictEqual(c.mcpServers[1].register.command, '/h/.local/bin/example-mcp');
assert.deepStrictEqual(c.mcpServers[1].connect.check, { kind: 'mcpTool', tool: 'whoami', args: {} });
assert.strictEqual(c.mcpServers[1].connect.doneWhen.file, '/h/.example-token.json');
assert.deepStrictEqual(c.mcpServers[0].connect.check, { kind: 'request', method: 'POST', url: 'https://mcp.example.com/mcp', body: 'initialize' });
assert.deepStrictEqual(c.mcpServers[2].connect.check, { kind: 'command', argv: ['/h/.local/bin/t-login', '--status'] });
assert.deepStrictEqual(c.mcpServers[2].connect.command, ['/h/.local/bin/t-login']);

// a minimal file, and defaults
const min = read({ name: 'Min' });
assert.deepStrictEqual(min.company, { name: 'Min', title: '', folder: '', steps: { email: '', gateway: '', tools: '', talk: '', signIn: '' }, email: null, gateway: null, mcpServers: [], jira: { site: '', email: '' }, skills: [], hooks: [], notes: {}, icons: {}, teams: null, topic: null, needsYou: null, skillPack: null, signIn: null,
  version: 0, published: null, parts: {}, keepSignIns: null, statusBar: null, newTabs: {}, stepsOff: null, activityBar: null, trimTranscripts: {} });
assert.deepStrictEqual(min.notes, []);
// topic: the company's rule for a tab's topic, and how many words a topic may have (parts/agents/src/topic.js), either
// one alone. A bad part is dropped with a note; the rest of the file loads
{
  const rule = 'Start with the Jira key when the message has one, like ABC-123 login timeout.';
  const t = read({ name: 'T', topic: { rule, words: 6 } });
  assert.deepStrictEqual([t.ok, t.company.topic, t.notes], [true, { rule, words: 6 }, []]);
  assert.deepStrictEqual(read({ name: 'T', topic: { rule: '  ' + rule + '\n' } }).company.topic, { rule, words: 0 }, 'trimmed; no limit');
  assert.deepStrictEqual(read({ name: 'T', topic: { words: 12 } }).company.topic, { rule: '', words: 12 }, 'a limit alone');
  assert.deepStrictEqual(read({ name: 'T', topic: { rule: 'Two\nlines.' } }).company.topic, { rule: 'Two\nlines.', words: 0 });
  assert.deepStrictEqual([read({ name: 'T', topic: {} }).company.topic, read({ name: 'T', topic: {} }).notes], [null, []]);
  assert.deepStrictEqual([read({ name: 'T', topic: null }).company.topic, read({ name: 'T', topic: null }).notes], [null, []]);
  for (const [topic, want, note] of [
    ['x', null, 'topic: must be an object; it is ignored'],
    [[rule], null, 'topic: must be an object; it is ignored'],
    [{ rule: '' }, null, 'topic.rule: must be text of 1 to 500 characters; it is ignored'],
    [{ rule: 'r'.repeat(501) }, null, 'topic.rule: must be text of 1 to 500 characters; it is ignored'],
    [{ rule: 7, words: 6 }, { rule: '', words: 6 }, 'topic.rule: must be text of 1 to 500 characters; it is ignored'],
    [{ rule: 'a\u0007bell' }, null, 'topic.rule: must be text of 1 to 500 characters; it is ignored'],
    [{ rule, words: 1 }, { rule, words: 0 }, 'topic.words: must be a whole number from 2 to 12; it is ignored'],
    [{ rule, words: 13 }, { rule, words: 0 }, 'topic.words: must be a whole number from 2 to 12; it is ignored'],
    [{ rule, words: 6.5 }, { rule, words: 0 }, 'topic.words: must be a whole number from 2 to 12; it is ignored'],
    [{ rule, words: '6' }, { rule, words: 0 }, 'topic.words: must be a whole number from 2 to 12; it is ignored'],
  ]) {
    const r = read({ ...EXAMPLE, topic });
    assert.strictEqual(r.ok, true, r.error);
    assert.deepStrictEqual([r.company.topic, r.notes], [want, [note]], JSON.stringify(topic));
  }
  assert.deepStrictEqual(read({ name: 'T', topic: { rule: 'r'.repeat(500) } }).company.topic, { rule: 'r'.repeat(500), words: 0 }, '500 characters is not too many');
}
// needsYou: the company's rule for Needs you, words the model that sorts Teams and Email goes by (note 612). A bad one is
// dropped with a note; the rest of the file loads
{
  const rule = 'All-hands mail is an announcement.', needsYou = (v) => { const r = read({ name: 'T', needsYou: v }); return [r.ok, r.company.needsYou, r.notes]; };
  assert.deepStrictEqual(needsYou({ rule }), [true, { rule }, []]);
  assert.deepStrictEqual(needsYou({ rule: `  ${rule}\n` }), [true, { rule }, []], 'trimmed');
  assert.deepStrictEqual(needsYou({ rule: `${rule}\n\tMail from Payroll matters.` }), [true, { rule: `${rule}\n\tMail from Payroll matters.` }, []], 'more than one line');
  assert.deepStrictEqual(needsYou({ rule: 'r'.repeat(1000) }), [true, { rule: 'r'.repeat(1000) }, []], '1,000 characters is not too many');
  for (const none of [undefined, null, {}]) assert.deepStrictEqual(needsYou(none), [true, null, []], JSON.stringify(none));
  const bad = 'needsYou.rule: must be text of 1 to 1000 characters; it is ignored';
  for (const [v, note] of [['x', 'needsYou: must be an object; it is ignored'], [[rule], 'needsYou: must be an object; it is ignored'],
    [{ rule: '' }, bad], [{ rule: ' \n ' }, bad], [{ rule: 'r'.repeat(1001) }, bad], [{ rule: 7 }, bad], [{ rule: null }, bad]]) {
    const r = read({ ...EXAMPLE, needsYou: v });
    assert.deepStrictEqual([r.ok, r.company.name, r.company.needsYou, r.notes], [true, EXAMPLE.name, null, [note]], JSON.stringify(v));
  }
  // of the control characters, only a tab and a line break
  for (let c = 0; c < 128; c++) {
    const it = `a${String.fromCharCode(c)}b`, text = c === 9 || c === 10 || (c > 31 && c < 127);
    assert.deepStrictEqual(needsYou({ rule: it }), text ? [true, { rule: it }, []] : [true, null, [bad]], JSON.stringify(it));
  }
}
// skillPack: the pack new chats start with (note 251), one of SKILL_PACK_IDS. A bad value is dropped with a note.
{
  assert.deepStrictEqual(require('../src/company').SKILL_PACK_IDS, [...require('../parts/agents/src/skillPacks').PACKS.map(p => p.id), 'none']);
  for (const id of ['tstack', 'pstack', 'superpowers', 'trivialpowers', 'none']) {
    const r = read({ name: 'T', skillPack: { default: id } }); assert.deepStrictEqual([r.ok, r.company.skillPack, r.notes], [true, { default: id }, []], id);
  }
  const sb = read({ name: 'T', skillPack: { default: 'tsack' } });
  assert.deepStrictEqual([sb.ok, sb.company.skillPack, sb.notes], [true, null, ['skillPack.default: must be one of tstack, pstack, superpowers, trivialpowers, none; it is ignored']]);
  const sn = read({ name: 'T', skillPack: { default: 5 } });
  assert.deepStrictEqual([sn.ok, sn.company.skillPack, sn.notes], [true, null, ['skillPack.default: must be one of tstack, pstack, superpowers, trivialpowers, none; it is ignored']]);
  assert.deepStrictEqual(read({ name: 'T', skillPack: 'tstack' }).notes, ['skillPack: must be an object; it is ignored']);
  assert.deepStrictEqual([read({ name: 'T', skillPack: {} }).company.skillPack, read({ name: 'T', skillPack: {} }).notes], [null, []]);
}
// teams.codeCommand: the company's program that opens Microsoft's page for Teams' sign-in code (in a browser its other
// sign-ins share), ~ expanded, its first word an absolute path. A bad one is dropped with a note.
{
  const t = read({ name: 'T', teams: { codeCommand: ['~/.local/bin/example-browser', '--device-code'] } });
  assert.strictEqual(t.ok, true, t.error);
  assert.deepStrictEqual(t.company.teams, { codeCommand: ['/h/.local/bin/example-browser', '--device-code'] });
  assert.deepStrictEqual(t.notes, []);
  assert.deepStrictEqual([read({ name: 'T', teams: {} }).company.teams, read({ name: 'T', teams: {} }).notes], [null, []]);
  for (const [teams, note] of [
    ['x', 'teams:'],
    [{ codeCommand: [] }, 'teams.codeCommand:'],
    [{ codeCommand: 'example-browser' }, 'teams.codeCommand:'],
    [{ codeCommand: ['/bin/x', 7] }, 'teams.codeCommand:'],
    [{ codeCommand: [''] }, 'teams.codeCommand:'],
    [{ codeCommand: ['relative/x'] }, 'teams.codeCommand[0]:'],
  ]) {
    const r = read({ ...EXAMPLE, teams });
    assert.strictEqual(r.ok, true, r.error);
    assert.strictEqual(r.company.teams, null, JSON.stringify(teams));
    assert.strictEqual(r.notes.length, 1, JSON.stringify(r.notes));
    assert.ok(r.notes[0].startsWith(note), r.notes[0]);
  }
// teams.timeOff: what the company files days off in, its name and its program (note 314); a bad one goes, and leaves the rest
{
  const t = read({ name: 'T', teams: { timeOff: { name: ' Acme HR ', command: ['~/.local/bin/acme-hr', 'time-off'], other: 1 } } });
  assert.deepStrictEqual([t.company.teams, t.notes], [{ timeOff: { name: 'Acme HR', command: ['/h/.local/bin/acme-hr', 'time-off'] } }, []]);
  assert.deepStrictEqual(read({ name: 'T', teams: { timeOff: null } }).notes, []);
  const command = ['/bin/x'];
  for (const [timeOff, note] of [
    ['Acme HR', 'teams.timeOff:'], [{ command }, 'teams.timeOff:'], [{ name: ' ', command }, 'teams.timeOff:'], [{ name: 'x'.repeat(41), command }, 'teams.timeOff:'],
    [{ name: 'Acme HR' }, 'teams.timeOff.command:'], [{ name: 'Acme HR', command: [] }, 'teams.timeOff.command:'], [{ name: 'Acme HR', command: ['/bin/x', 7] }, 'teams.timeOff.command:'],
    [{ name: 'Acme HR', command: ['acme-hr'] }, 'teams.timeOff.command[0]:'],
  ]) {
    const r = read({ name: 'T', teams: { rooms: 'Room-', timeOff } });
    assert.deepStrictEqual([r.company.teams, r.notes.length, r.notes[0].startsWith(note)], [{ rooms: 'Room-' }, 1, true], JSON.stringify([timeOff, r.notes]));
  }
  // page: its own page for asking, which a window whose person is at another computer opens; a bad one goes alone
  const withPage = (page) => { const r = read({ name: 'T', teams: { timeOff: { name: 'Acme HR', command, page } } }); return [r.company.teams.timeOff, r.notes]; };
  assert.deepStrictEqual(withPage('https://hr.example.com/time-off?form=1'), [{ name: 'Acme HR', command, page: 'https://hr.example.com/time-off?form=1' }, []]);
  assert.deepStrictEqual(withPage(null), [{ name: 'Acme HR', command }, []]);
  for (const page of ['http://hr.example.com/', 'hr.example.com/form', 'javascript:alert(1)', '', 7, ['https://hr.example.com/']]) {
    assert.deepStrictEqual(withPage(page), [{ name: 'Acme HR', command }, ['teams.timeOff.page: must be an https URL; it is ignored']], JSON.stringify(page));
  }
}
// teams.rooms: how the names of the company's meeting rooms start (note 313); a bad one goes, and leaves codeCommand
{
  assert.deepStrictEqual([read({ name: 'T', teams: { rooms: ' Room- ' } }).company.teams, read({ name: 'T', teams: { rooms: 'Room-' } }).notes], [{ rooms: 'Room-' }, []]);
  for (const rooms of ['', '  ', 7, ['Room-'], 'x'.repeat(101)]) {
    const r = read({ name: 'T', teams: { codeCommand: ['/bin/x'], rooms } });
    assert.deepStrictEqual([r.company.teams, r.notes], [{ codeCommand: ['/bin/x'] }, ['teams.rooms: must be text of 1 to 100 characters; it is ignored']], JSON.stringify(rooms));
  }
  assert.deepStrictEqual(read({ name: 'T', teams: { codeCommand: [], rooms: 'Room-' } }).company.teams, { rooms: 'Room-' });
}
// signIn: the company's sign-in profile (note 821): its name, and the program its page opens in
{
  const CO = { ...EXAMPLE, email: { domain: 'example.com', env: 'EXAMPLE_EMAIL' } };
  const r = read({ ...CO, signIn: { name: ' Claude Enterprise ', browserCommand: ['~/.local/bin/example-sign-in-browser', '--work'] },
    steps: { signIn: 'Sign in to Claude' }, notes: { signIn: 'Use your work account.' } });
  assert.strictEqual(r.ok, true, r.error);
  assert.deepStrictEqual(r.company.signIn, { name: 'Claude Enterprise', browserCommand: ['/h/.local/bin/example-sign-in-browser', '--work'] });
  assert.deepStrictEqual([r.company.steps.signIn, r.company.notes.companySignIn, r.notes], ['Sign in to Claude', 'Use your work account.', []]);
  assert.deepStrictEqual(read({ ...CO, signIn: { name: 'Claude Enterprise' } }).company.signIn, { name: 'Claude Enterprise', browserCommand: null });
  assert.deepStrictEqual([read(CO).company.signIn, read(CO).company.steps.signIn, read(CO).notes], [null, '', []]);
  assert.strictEqual(read({ ...CO, signIn: { name: 'n'.repeat(200) } }).company.signIn.name.length, 200);
  // left out with one note; the rest of the file loads, the gateway with it
  for (const [data, note] of [
    [{ ...CO, signIn: 'x' }, 'signIn:'], [{ ...CO, signIn: {} }, 'signIn.name:'], [{ ...CO, signIn: { name: '  ' } }, 'signIn.name:'],
    [{ ...CO, signIn: { name: 'n'.repeat(201) } }, 'signIn.name:'], [{ ...CO, signIn: { name: CO.name.toUpperCase() } }, 'signIn.name:'],
    [{ ...EXAMPLE, signIn: { name: 'Claude Enterprise' } }, 'signIn:'],   // no email section
  ]) {
    const x = read(data);
    assert.deepStrictEqual([x.ok, x.company.signIn, !!x.company.gateway, x.notes.length], [true, null, true, 1], JSON.stringify(data.signIn));
    assert.ok(x.notes[0].startsWith(note), x.notes[0]);
  }
  // a bad program alone is left out: the profile stays, its page steered as note 230 steers it
  for (const [browserCommand, note] of [[[], 'signIn.browserCommand:'], ['x', 'signIn.browserCommand:'], [['/bin/x', 7], 'signIn.browserCommand:'],
    [[''], 'signIn.browserCommand:'], [['relative/x'], 'signIn.browserCommand[0]:']]) {
    const x = read({ ...CO, signIn: { name: 'Claude Enterprise', browserCommand } });
    assert.deepStrictEqual([x.company.signIn, x.notes.length], [{ name: 'Claude Enterprise', browserCommand: null }, 1]);
    assert.ok(x.notes[0].startsWith(note), x.notes[0]);
  }
}
}
// email: the Get started page asks for the user's address on the company's domain; tools get it in the env named
{
  const em = read({ name: 'E', email: { domain: 'Example.com', env: 'EXAMPLE_EMAIL' }, steps: { email: 'Your work email' } });
  assert.strictEqual(em.ok, true, em.error);
  assert.deepStrictEqual(em.company.email, { domain: 'example.com', env: 'EXAMPLE_EMAIL', example: '', gitOrgs: [] });
  assert.strictEqual(em.company.steps.email, 'Your work email');
  assert.deepStrictEqual(em.notes, []);
  assert.deepStrictEqual(read({ name: 'E', email: { domain: 'example.com' } }).company.email, { domain: 'example.com', env: '', example: '', gitOrgs: [] });
  // example: the name part the box shows in grey before @<domain> (the company's own format, such as first.last)
  assert.deepStrictEqual(read({ name: 'E', email: { domain: 'example.com', example: 'first.last' } }).company.email, { domain: 'example.com', env: '', example: 'first.last', gitOrgs: [] });
  for (const example of ['', 'a@b', 'has space', 'x'.repeat(65), 7]) {
    const r = read({ name: 'E', email: { domain: 'example.com', example } });
    assert.deepStrictEqual([r.company.email, r.notes.length], [{ domain: 'example.com', env: '', example: '', gitOrgs: [] }, 1], JSON.stringify(example));
    assert.ok(r.notes[0].startsWith('email.example:'), r.notes[0]);
  }
  // gitOrgs: the company's GitHub organizations, whose repos commit as the saved address (src/gitIdentity.js); each kept
  // as written, once, in any case (GitHub's names are one in any)
  assert.deepStrictEqual(read({ name: 'E', email: { domain: 'example.com', gitOrgs: ['acme-co', 'Acme-Labs', 'acme-co', 'ACME-CO', 'acme-labs', 'a'.repeat(39)] } }).company.email,
    { domain: 'example.com', env: '', example: '', gitOrgs: ['acme-co', 'Acme-Labs', 'a'.repeat(39)] });
  // a name GitHub wouldn't take is left out with a note; the rest of the list stays
  for (const org of ['', '-acme', 'acme-', 'ac--me', 'ac me', 'acme/co', 'a'.repeat(40), 7]) {
    const r = read({ name: 'E', email: { domain: 'example.com', gitOrgs: ['acme-co', org] } });
    assert.deepStrictEqual([r.company.email.gitOrgs, r.notes.length], [['acme-co'], 1], JSON.stringify(org));
    assert.ok(r.notes[0].startsWith('email.gitOrgs:'), r.notes[0]);
  }
  // not a list: ignored with a note, and the email step stays
  for (const gitOrgs of ['acme-co', { 'acme-co': true }, 7]) {
    const r = read({ name: 'E', email: { domain: 'example.com', gitOrgs } });
    assert.deepStrictEqual([r.company.email.gitOrgs, r.notes.length], [[], 1], JSON.stringify(gitOrgs));
    assert.ok(r.notes[0].startsWith('email.gitOrgs:'), r.notes[0]);
  }
  invalid({ name: 'E', steps: { email: '' } }, 'steps.email');
  // a bad section is dropped with a note: no email step
  for (const [email, note] of [
    ['example.com', 'email:'],
    [{}, 'email.domain:'],
    [{ domain: 'example' }, 'email.domain:'],
    [{ domain: 'ex ample.com' }, 'email.domain:'],
    [{ domain: '@example.com' }, 'email.domain:'],
    [{ domain: 'example.com', env: 'lower' }, 'email.env:'],
    [{ domain: 'example.com', env: '1X' }, 'email.env:'],
    [{ domain: 'example.com', env: 'PATH' }, 'email.env:'],
  ]) {
    const r = read({ ...EXAMPLE, email });
    assert.strictEqual(r.ok, true, r.error);
    assert.strictEqual(r.company.email, null, JSON.stringify(email));
    assert.strictEqual(r.notes.length, 1, JSON.stringify(r.notes));
    assert.ok(r.notes[0].startsWith(note), r.notes[0]);
  }
}
// notes: the company's own text at the top of a step's details, keyed as steps is (gateway, talk) or by step id. talk,
// the talk step's, is still read though the step is gone (Sean, 2026-12-18), so that no company's file breaks
{
  const r = read({ name: 'N', notes: { github: 'Create your own account.\n\nThen ask for access.', gateway: 'Ask IT.', talk: 'Say hi.', secrets: 'Report a leaked key to security.' } });
  assert.strictEqual(r.ok, true, r.error);
  assert.deepStrictEqual(r.company.notes, { github: 'Create your own account.\n\nThen ask for access.', claude: 'Ask IT.', agents: 'Say hi.', secrets: 'Report a leaked key to security.' });
  assert.deepStrictEqual(r.notes, []);
  // a bad note is dropped with a note; the rest stay
  const bad = read({ name: 'N', notes: { github: 'ok', nope: 'x', jira: '', teams: 7, parts: 'x'.repeat(2001), codebase: 'a\u0007b' } });
  assert.deepStrictEqual(bad.company.notes, { github: 'ok' });
  assert.strictEqual(bad.notes.length, 5, JSON.stringify(bad.notes));
  assert.ok(bad.notes.every((x) => x.startsWith('notes.')), JSON.stringify(bad.notes));
  const notObj = read({ name: 'N', notes: 'x' });
  assert.deepStrictEqual([notObj.ok, notObj.company.notes, notObj.notes.length], [true, {}, 1]);
}
// icons: the company's own mark in place of a vendor's, a file beside the company file; one file, or light and dark
{
  for (const f of ['mark-black.svg', 'mark-white.svg', 'mark.png', 'mark.txt']) fs.writeFileSync(path.join(dir, f), '<svg/>');
  const r = read({ name: 'I', icons: { claude: { light: 'mark-black.svg', dark: 'mark-white.svg' }, codex: 'mark.png' } });
  assert.strictEqual(r.ok, true, r.error);
  assert.deepStrictEqual(r.company.icons, {
    claude: { light: path.join(dir, 'mark-black.svg'), dark: path.join(dir, 'mark-white.svg') },
    codex: { light: path.join(dir, 'mark.png'), dark: path.join(dir, 'mark.png') },
  });
  assert.deepStrictEqual(r.notes, []);
  assert.deepStrictEqual(read({ name: 'I' }).company.icons, {});
  // a bad entry is dropped with a note; the rest stay
  for (const [icons, note, kept] of [
    ['mark.png', 'icons:', {}],
    [{ gemini: 'mark.png' }, 'icons.gemini:', {}],
    [{ claude: 'missing.svg' }, 'icons.claude:', {}],
    [{ claude: 'mark.txt' }, 'icons.claude:', {}],
    [{ claude: { light: 'mark-black.svg' } }, 'icons.claude:', {}],
    [{ claude: 7, codex: 'mark.png' }, 'icons.claude:', { codex: { light: path.join(dir, 'mark.png'), dark: path.join(dir, 'mark.png') } }],
  ]) {
    const b = read({ name: 'I', icons });
    assert.strictEqual(b.ok, true, b.error);
    assert.deepStrictEqual(b.company.icons, kept, JSON.stringify(icons));
    assert.strictEqual(b.notes.length, 1, JSON.stringify(b.notes));
    assert.ok(b.notes[0].startsWith(note), b.notes[0]);
  }
}
// icons.ai: the company's mark on the AI activity bar, copied over the .svg file the manifest names: an .svg only
{
  const black = path.join(dir, 'mark-black.svg'), white = path.join(dir, 'mark-white.svg');
  const both = read({ name: 'I', icons: { ai: { light: 'mark-black.svg', dark: 'mark-white.svg' } } });
  assert.deepStrictEqual([both.ok, both.company.icons, both.notes], [true, { ai: { light: black, dark: white } }, []]);
  assert.deepStrictEqual(read({ name: 'I', icons: { ai: 'mark-black.svg' } }).company.icons, { ai: { light: black, dark: black } });
  for (const ai of ['mark.png', { light: 'mark-black.svg', dark: 'mark.png' }]) {
    const b = read({ name: 'I', icons: { ai, claude: 'mark.png' } });
    assert.deepStrictEqual(b.company.icons, { claude: { light: path.join(dir, 'mark.png'), dark: path.join(dir, 'mark.png') } }, JSON.stringify(ai));
    assert.deepStrictEqual(b.notes, ['icons.ai: must name an .svg file beside the company file, or { light, dark } of them; it is ignored']);
  }
}
// icons.working: a working tab's icon, the company's mark being drawn: an .svg only, since it moves
{
  const black = path.join(dir, 'mark-black.svg'), white = path.join(dir, 'mark-white.svg');
  const both = read({ name: 'I', icons: { working: { light: 'mark-black.svg', dark: 'mark-white.svg' } } });
  assert.deepStrictEqual([both.ok, both.company.icons, both.notes], [true, { working: { light: black, dark: white } }, []]);
  assert.deepStrictEqual(read({ name: 'I', icons: { working: 'mark-white.svg' } }).company.icons, { working: { light: white, dark: white } });
  for (const working of ['mark.png', { light: 'mark.png', dark: 'mark-white.svg' }]) {
    const b = read({ name: 'I', icons: { working, claude: 'mark-black.svg' } });
    assert.deepStrictEqual(b.company.icons, { claude: { light: black, dark: black } }, JSON.stringify(working));
    assert.deepStrictEqual(b.notes, ['icons.working: must name an .svg file beside the company file, or { light, dark } of them; it is ignored']);
  }
}
// jira: the site and email the Get started page fills in; never a token (one there is ignored)
const jr = read({ name: 'J', jira: { site: 'https://example.atlassian.net', email: 'you@example.com', token: 'tok-1' } });
assert.strictEqual(jr.ok, true, jr.error);
assert.deepStrictEqual(jr.company.jira, { site: 'https://example.atlassian.net', email: 'you@example.com' });
assert.deepStrictEqual(jr.notes, []);
assert.ok(!JSON.stringify(jr.company).includes('tok-1'));
assert.deepStrictEqual(read({ name: 'J', jira: { site: 'https://example.atlassian.net' } }).company.jira, { site: 'https://example.atlassian.net', email: '' });
// a bad site or email is dropped with a note; the rest of the file still loads
for (const [jira, want, note] of [
  [{ site: 'http://example.atlassian.net', email: 'you@example.com' }, { site: '', email: 'you@example.com' }, 'jira.site:'],
  [{ site: 'example.atlassian.net' }, { site: '', email: '' }, 'jira.site:'],
  [{ site: 42 }, { site: '', email: '' }, 'jira.site:'],
  [{ site: 'https://example.atlassian.net', email: 'you' }, { site: 'https://example.atlassian.net', email: '' }, 'jira.email:'],
  [{ email: 'you@example' }, { site: '', email: '' }, 'jira.email:'],
  [{ email: 'a b@example.com' }, { site: '', email: '' }, 'jira.email:'],
  ['https://example.atlassian.net', { site: '', email: '' }, 'jira:'],
]) {
  const r = read({ ...EXAMPLE, jira });
  assert.strictEqual(r.ok, true, r.error);
  assert.deepStrictEqual(r.company.jira, want, JSON.stringify(jira));
  assert.strictEqual(r.notes.length, 1);
  assert.ok(r.notes[0].startsWith(note), r.notes[0]);
  assert.strictEqual(r.company.gateway.name, 'Example Gateway', 'the rest still loads');
}
// connect.button: a command or mcpTool row's Connect label; a bad one is dropped with a note
{
  const withButton = (button, id = 'tickets') => { const d = clone(EXAMPLE); d.mcpServers.find((x) => x.id === id).connect.button = button; return read(d); };
  const btn = (r, id = 'tickets') => r.company.mcpServers.find((x) => x.id === id).connect.button;
  assert.strictEqual(btn(read(EXAMPLE)), '');
  const ok = withButton('  Sign in with Example  ');
  assert.deepStrictEqual([ok.ok, btn(ok), ok.notes], [true, 'Sign in with Example', []]);
  assert.strictEqual(btn(withButton('Sign in', 'mail'), 'mail'), 'Sign in');
  for (const [b, id] of [['x'.repeat(41)], [''], ['  '], [42], ['a\nb'], ['Sign in', 'docs']]) {
    const r = withButton(b, id);
    assert.strictEqual(r.ok, true, r.error);
    assert.strictEqual(btn(r, id || 'tickets'), '', JSON.stringify(b));
    assert.strictEqual(r.notes.length, 1);
    assert.ok(r.notes[0].startsWith(`mcpServers[${id === 'docs' ? 0 : 2}].connect.button:`), r.notes[0]);
  }
}
// connect.screen: a command whose sign-in shows a window on the computer Agentic Works runs on (note 314); a bad one is
// dropped with a note
{
  const withScreen = (screen, i = 2) => { const d = clone(EXAMPLE); d.mcpServers[i].connect.screen = screen; const r = read(d); assert.strictEqual(r.ok, true, r.error); return [r.company.mcpServers[i].connect.screen, r.notes]; };
  assert.deepStrictEqual(read(EXAMPLE).company.mcpServers.map((s) => s.connect.screen), [false, false, false]);
  assert.deepStrictEqual([true, false, null].map((v) => withScreen(v)), [[true, []], [false, []], [false, []]]);
  for (const v of ['true', 1, {}]) assert.deepStrictEqual(withScreen(v), [false, ['mcpServers[2].connect.screen: must be true or false; it is ignored']], JSON.stringify(v));
  for (const i of [0, 1]) assert.deepStrictEqual([withScreen(true, i), withScreen(false, i)], [[false, [`mcpServers[${i}].connect.screen: only a command row's sign-in shows a window; it is ignored`]], [false, []]]);
}
// connect.keep: the tool's long-lived sign-in may be kept in VS Code's storage (note 140): the command that renews it, and
// the tool's first version that lives with it. A bad one is dropped whole, with a note
{
  const file = (keep, more = []) => ({ name: 'Acme', mcpServers: [{ id: 'acme-jira', name: 'Acme Jira', about: 'tickets', register: { type: 'stdio', command: '/opt/acme/jira' },
    connect: { kind: 'command', command: ['~/.acme/login'], doneWhen: { file: '~/.acme/jira.json' }, keep } }, ...more] });
  const kept = (keep) => { const r = read(file(keep)); return [r.ok, r.company.mcpServers[0].connect.keep, r.notes]; };
  const AT = 'mcpServers[0].connect.keep';
  const RENEW = `${AT}.renew: must be a command whose program is an absolute path or starts with ~/; keep is ignored`;
  const FROM = `${AT}.from: must be a version, such as 1.2.0; keep is ignored`;
  assert.deepStrictEqual(kept({ renew: ['~/bin/renew', '--x'] }), [true, { renew: ['/h/bin/renew', '--x'], from: '' }, []]);
  assert.deepStrictEqual(kept({ renew: ['/bin/renew'], from: '0.3.0' }), [true, { renew: ['/bin/renew'], from: '0.3.0' }, []]);
  assert.deepStrictEqual(kept({ renew: ['/bin/renew', '~/x'] }), [true, { renew: ['/bin/renew', '~/x'], from: '' }, []], 'only the program is expanded');
  for (const none of [undefined, null]) assert.deepStrictEqual(kept(none), [true, null, []]);
  for (const [keep, note] of [[true, `${AT}: must be an object; it is ignored`], [['/r'], `${AT}: must be an object; it is ignored`],
    [{}, RENEW], [{ renew: [] }, RENEW], [{ renew: 'renew' }, RENEW], [{ renew: ['renew'] }, RENEW], [{ renew: ['/r', 1] }, RENEW],
    [{ renew: 'microsoft' }, `${AT}.renew: this version can't renew Microsoft's sign-in yet; keep is ignored`],
    [{ renew: ['/r'], from: 'v1' }, FROM], [{ renew: ['/r'], from: 3 }, FROM], [{ renew: ['/r'], from: ['1'] }, FROM], [{ renew: ['/r'], from: null }, FROM],
    [{ renew: ['/r'], form: '0.3.0' }, `${AT}.form: not one of renew, from; keep is ignored`],
  ]) assert.deepStrictEqual(kept(keep), [true, null, [note]], JSON.stringify(keep));
  // the file kept is doneWhen's: without one there is nothing to keep
  const bare = file({ renew: ['/r'] });
  bare.mcpServers[0].connect = { kind: 'none', keep: { renew: ['/r'] } };
  const none = read(bare);
  assert.deepStrictEqual([none.ok, none.company.mcpServers[0].connect.keep, none.notes], [true, null, [`${AT}: needs doneWhen, whose file is the one kept; it is ignored`]]);
  // a file that is no absolute path can't be kept; doneWhen itself stays as it was
  const relative = file({ renew: ['/r'] });
  relative.mcpServers[0].connect.doneWhen = { file: 'acme/jira.json' };
  const rel = read(relative), conn = rel.company.mcpServers[0].connect;
  assert.deepStrictEqual([rel.ok, conn.keep, rel.notes], [true, null, [`${AT}: the file of doneWhen must be an absolute path or start with ~/; it is ignored`]]);
  assert.strictEqual(conn.doneWhen.file, 'acme/jira.json');
  // of two servers that name one file, however they write it, the first keeps it
  const two = (doneWhen) => ({ id: 'acme-two', name: 'Acme Two', about: 'more', register: { type: 'stdio', command: '/opt/acme/two' },
    connect: { kind: 'none', doneWhen: { file: doneWhen }, keep: { renew: ['/two'] } } });
  const keeps = (r) => r.company.mcpServers.map((s) => s.connect.keep && s.connect.keep.renew[0]);
  for (const same of ['~/.acme/../.acme/jira.json', '/h/.acme/jira.json', '/h/.acme/../.acme/jira.json']) {
    const r = read(file({ renew: ['/r'] }, [two(same)]));
    assert.deepStrictEqual([r.ok, keeps(r), r.notes], [true, ['/r', null], ['mcpServers[1].connect.keep: acme-jira keeps that file already; it is ignored']], same);
  }
  const other = read(file({ renew: ['/r'] }, [two('~/.acme/two.json')]));
  assert.deepStrictEqual([keeps(other), other.notes], [['/r', '/two'], []]);
  // a keep that was dropped keeps nothing
  const after = read(file({ renew: [] }, [two('~/.acme/jira.json')]));
  assert.deepStrictEqual([keeps(after), after.notes], [[null, '/two'], [RENEW]]);
}
// keepSignIns: the company turns that on for its people; a bad value is dropped with a note
{
  const keeps = (keepSignIns) => { const r = read({ name: 'Acme', keepSignIns }); return [r.ok, r.company.keepSignIns, r.notes]; };
  for (const v of [true, false]) assert.deepStrictEqual(keeps(v), [true, v, []]);
  for (const v of [undefined, null]) assert.deepStrictEqual(keeps(v), [true, null, []]);
  assert.deepStrictEqual(keeps('yes'), [true, null, ['keepSignIns: must be true or false; it is ignored']]);
}
// folder: the folder the company's people open VS Code on (note 151); a bad value is dropped with a note
{
  const opens = (folder) => { const r = read({ name: 'Acme', folder }); return [r.ok, r.company.folder, r.notes]; };
  assert.deepStrictEqual(opens('~/acme'), [true, '/h/acme', []]);
  assert.deepStrictEqual(opens('/srv/acme'), [true, '/srv/acme', []]);
  assert.deepStrictEqual(opens('~'), [true, '/h', []]);
  // as VS Code writes a folder: no slash at the end, one between, and no dots on the way
  for (const v of ['~/acme/', '~/acme//', '~//acme', '/h/x/../acme', '~/./acme']) assert.deepStrictEqual(opens(v), [true, '/h/acme', []], v);
  for (const v of [undefined, null]) assert.deepStrictEqual(opens(v), [true, '', []]);
  // a path that doesn't say where it starts, the whole disk, and what is no path
  for (const v of ['acme', './acme', '~other/acme', '', '/', '//', '/..', 7, true, ['~/acme'], { path: '~/acme' }]) {
    assert.deepStrictEqual(opens(v), [true, '', ['folder: must be an absolute path, or one from ~/, and not the whole disk; it is ignored']], JSON.stringify(v));
  }
}
// skills: id and source; ~ expands, a relative source is from the company file's folder; a bad one makes the file invalid
{
  assert.deepStrictEqual(read(EXAMPLE).company.skills, []);
  const sk = read({ name: 'S', skills: [{ id: 'ms-teams', source: '~/pkg/ms-teams' }, { id: 'b2', source: 'skills/b2' }, { id: 'c', source: '/abs/c' }] });
  assert.strictEqual(sk.ok, true, sk.error);
  assert.deepStrictEqual(sk.company.skills, [{ id: 'ms-teams', source: '/h/pkg/ms-teams', default: true }, { id: 'b2', source: path.join(dir, 'skills/b2'), default: true }, { id: 'c', source: '/abs/c', default: true }]);
  // default: false, a skill the user turns on in the Skills list (src/skillChoices.js); true or absent, on until turned off
  const opt = read({ name: 'S', skills: [{ id: 'a', source: '/a', default: false }, { id: 'b', source: '/b', default: true }] });
  assert.deepStrictEqual(opt.company.skills.map((x) => [x.id, x.default]), [['a', false], ['b', true]]);
  assert.match(read({ name: 'S', skills: [{ id: 'a', source: '/a', default: 'no' }] }).error, /^skills\[0\]\.default: /);
  for (const [skills, at] of [['x', 'skills:'], [[1], 'skills[0]:'], [[{ id: 'Teams', source: 'a' }], 'skills[0].id:'], [[{ id: 'a--b', source: 'a' }], 'skills[0].id:'],
    [[{ id: '../x', source: 'a' }], 'skills[0].id:'], [[{ id: 'a', source: '' }], 'skills[0].source:'], [[{ id: 'a', source: 'x' }, { id: 'a', source: 'y' }], 'skills[1].id:']]) {
    const r = read({ name: 'S', skills });
    assert.strictEqual(r.ok, false, JSON.stringify(skills));
    assert.ok(r.error.startsWith(at), r.error);
  }
}
// hooks: the company's own Claude Code hooks, a program each, run in every Claude tab (note 820). id, event, an optional
// matcher and a .js source; ~ expands, a relative source is from the company file's folder; a bad one makes the file invalid
{
  assert.deepStrictEqual(read(EXAMPLE).company.hooks, []);
  const hk = read({ name: 'H', hooks: [
    { id: 'reply-format', event: 'PreToolUse', matcher: 'mcp__mail__respond', source: 'hooks/reply-format.js' },
    { id: 'start-note', event: 'SessionStart', source: '~/pkg/start.js', timeout: 5 }] });
  assert.strictEqual(hk.ok, true, hk.error);
  assert.deepStrictEqual(hk.company.hooks, [
    { id: 'reply-format', event: 'PreToolUse', matcher: 'mcp__mail__respond', source: path.join(dir, 'hooks/reply-format.js'), timeout: 10 },
    { id: 'start-note', event: 'SessionStart', matcher: '', source: '/h/pkg/start.js', timeout: 5 }]);
  for (const [hooks, at] of [['x', 'hooks:'], [[1], 'hooks[0]:'],
    [[{ id: 'A b', event: 'PreToolUse', source: 'a.js' }], 'hooks[0].id:'],
    [[{ id: 'a', event: 'BeforeTool', source: 'a.js' }], 'hooks[0].event:'],
    [[{ id: 'a', event: 'PreToolUse', source: 'a.sh' }], 'hooks[0].source:'],
    [[{ id: 'a', event: 'PreToolUse', source: '' }], 'hooks[0].source:'],
    [[{ id: 'a', event: 'PreToolUse', matcher: 3, source: 'a.js' }], 'hooks[0].matcher:'],
    [[{ id: 'a', event: 'PreToolUse', source: 'a.js', timeout: 0 }], 'hooks[0].timeout:'],
    [[{ id: 'a', event: 'PreToolUse', source: 'a.js', timeout: 601 }], 'hooks[0].timeout:'],
    [[{ id: 'a', event: 'PreToolUse', source: 'a.js' }, { id: 'a', event: 'PostToolUse', source: 'b.js' }], 'hooks[1].id:']]) {
    const r = read({ name: 'H', hooks });
    assert.strictEqual(r.ok, false, JSON.stringify(hooks));
    assert.ok(r.error.startsWith(at), r.error);
  }
  // the bounds, each way: an id of 64 and timeouts of 1 and 600 are taken; an id of 65 and a timeout of 1.5 are not
  const edge = read({ name: 'H', hooks: [{ id: 'a'.repeat(64), event: 'PreToolUse', source: 'a.js', timeout: 1 },
    { id: 'b', event: 'PreToolUse', source: 'b.js', timeout: 600 }] });
  assert.strictEqual(edge.ok, true, edge.error);
  assert.deepStrictEqual(edge.company.hooks.map((h) => [h.id.length, h.timeout]), [[64, 1], [1, 600]]);
  for (const [hooks, at] of [[[{ id: 'a'.repeat(65), event: 'PreToolUse', source: 'a.js' }], 'hooks[0].id:'],
    [[{ id: 'a', event: 'PreToolUse', source: 'a.js', timeout: 1.5 }], 'hooks[0].timeout:']]) {
    const r = read({ name: 'H', hooks });
    assert.strictEqual(r.ok, false, JSON.stringify(hooks));
    assert.ok(r.error.startsWith(at), r.error);
  }
  // the events are Claude Code's own, as the Agent SDK this repo runs lists them: a new one there is offered here too
  const dts = fs.readFileSync(path.join(__dirname, '..', 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'sdk.d.ts'), 'utf8');
  const sdk = /HOOK_EVENTS: readonly \[([^\]]*)\]/.exec(dts)[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
  assert.deepStrictEqual(HOOK_EVENTS, sdk);
}
// steps.talk: the Talk to Claude or Codex step's name (Sean, 2026-11-24); the step is gone (2026-12-18), and the name is
// still read, checked as before and unused, so that no company's file breaks
assert.deepStrictEqual(read({ name: 'T', steps: { talk: 'Talk to Example Gateway' } }).company.steps, { email: '', gateway: '', tools: '', talk: 'Talk to Example Gateway', signIn: '' });
const g = read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k' } }).company.gateway;
assert.deepStrictEqual(g, { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', requiredModel: '', env: {}, keyFiles: [], terminal: false, openTabOnTalk: false, routerPrefixes: [], keyCommand: null, budgetCommand: null, usagePage: '' });
// gateway.openTabOnTalk: a company installer's first run opens a Claude tab on the gateway by itself, empty (named for
// Get started's Talk step, gone since 2026-12-18); off unless true
const ot = (openTabOnTalk) => read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', openTabOnTalk } });
assert.strictEqual(ot(true).company.gateway.openTabOnTalk, true);
assert.strictEqual(ot(false).company.gateway.openTabOnTalk, false);
// router prefixes: optional, non-empty strings
const rp = read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', routerPrefixes: ['example-router'] } });
assert.deepStrictEqual(rp.company.gateway.routerPrefixes, ['example-router']);
// a key command: argv, its first word absolute or ~/ (expanded)
const kc = (keyCommand) => read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', keyCommand } });
assert.deepStrictEqual(kc(['~/.local/bin/get-key', '--gateway', 'g']).company.gateway.keyCommand, ['/h/.local/bin/get-key', '--gateway', 'g']);
assert.deepStrictEqual(kc(['/usr/local/bin/get-key']).company.gateway.keyCommand, ['/usr/local/bin/get-key']);
assert.strictEqual(kc(null).company.gateway.keyCommand, null);
// a budget command: argv, as the key command (note 231)
const bc = (budgetCommand) => read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', budgetCommand } });
assert.deepStrictEqual(bc(['~/.local/bin/get-budget', '--json']).company.gateway.budgetCommand, ['/h/.local/bin/get-budget', '--json']);
assert.strictEqual(bc(null).company.gateway.budgetCommand, null);
assert.strictEqual(bc(undefined).company.gateway.budgetCommand, null);
for (const [v, at] of [[[], 'gateway.budgetCommand:'], [['relative/get-budget'], 'gateway.budgetCommand[0]:'], ['~/x', 'gateway.budgetCommand:']]) {
  const r = bc(v); assert.strictEqual(r.ok, false, JSON.stringify(v)); assert.ok(r.error.startsWith(at), r.error);
}
// the page the footer's budget reading links to
const up = (usagePage) => read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', usagePage } });
assert.strictEqual(up('https://a.example.com/usage/').company.gateway.usagePage, 'https://a.example.com/usage/');
assert.strictEqual(up(undefined).company.gateway.usagePage, '');
for (const v of ['ftp://a.example.com/u', 'a.example.com/u', 7]) {
  const r = up(v); assert.strictEqual(r.ok, false, String(v)); assert.ok(r.error.startsWith('gateway.usagePage:'), r.error);
}

// missing and unreadable JSON
assert.deepStrictEqual({ ...readCompany(path.join(dir, 'nope.json')), error: undefined }, { ok: false, missing: true, error: undefined });
const bad = read('{');
assert.strictEqual(bad.ok, false);
assert.strictEqual(bad.missing, false);
assert.ok(/JSON/.test(bad.error), bad.error);

// each is invalid, naming the path
const mut = (fn) => { const d = clone(EXAMPLE); fn(d); return d; };
invalid(mut((d) => { delete d.name; }), 'name');
invalid(mut((d) => { d.gateway.baseUrls = []; }), 'gateway.baseUrls');
invalid(mut((d) => { d.gateway.baseUrls = ['ftp://x']; }), 'gateway.baseUrls[0]');
invalid(mut((d) => { d.gateway.routerPrefixes = 'example-router'; }), 'gateway.routerPrefixes');
invalid(mut((d) => { d.gateway.openTabOnTalk = 'yes'; }), 'gateway.openTabOnTalk');
invalid(mut((d) => { d.gateway.routerPrefixes = ['ok', 3]; }), 'gateway.routerPrefixes[1]');
invalid(mut((d) => { d.gateway.routerPrefixes = ['']; }), 'gateway.routerPrefixes[0]');
invalid(mut((d) => { d.mcpServers[1].id = 'docs'; }), 'mcpServers[1].id');
// skillCatalog: a server marked as the company's skill catalog (the sidebar's one switch for it); a boolean, and on at
// most one server
assert.strictEqual(c.mcpServers[0].skillCatalog, false);
assert.strictEqual(read(mut((d) => { d.mcpServers[0].skillCatalog = true; })).company.mcpServers[0].skillCatalog, true);
invalid(mut((d) => { d.mcpServers[0].skillCatalog = 'yes'; }), 'mcpServers[0].skillCatalog');
invalid(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[1].skillCatalog = true; }), 'mcpServers[1].skillCatalog');
// skillList: where the catalog's skills are listed (the Skills tab's tree, note 101): an https address, fetched with the
// register's headers, so only on the skill catalog and only an http one; `open`, the groups shown first
assert.strictEqual(c.mcpServers[0].skillList, null);
assert.deepStrictEqual(read(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[0].skillList = { url: 'https://mcp.example.com/skills/list', open: ['platform', 'data'] }; })).company.mcpServers[0].skillList,
  { url: 'https://mcp.example.com/skills/list', open: ['platform', 'data'] });
assert.deepStrictEqual(read(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[0].skillList = { url: 'https://mcp.example.com/skills/list' }; })).company.mcpServers[0].skillList,
  { url: 'https://mcp.example.com/skills/list', open: [] });
invalid(mut((d) => { d.mcpServers[0].skillList = { url: 'https://mcp.example.com/skills/list' }; }), 'mcpServers[0].skillList');   // not the catalog
invalid(mut((d) => { d.mcpServers[1].skillCatalog = true; d.mcpServers[1].skillList = { url: 'https://mcp.example.com/skills/list' }; }), 'mcpServers[1].skillList');   // a stdio server: no headers to send
invalid(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[0].skillList = { url: 'http://mcp.example.com/skills/list' }; }), 'mcpServers[0].skillList.url');
invalid(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[0].skillList = { url: 'https://mcp.example.com/list?t=${token}' }; }), 'mcpServers[0].skillList.url');
invalid(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[0].skillList = 'https://mcp.example.com/skills/list'; }), 'mcpServers[0].skillList');
invalid(mut((d) => { d.mcpServers[0].skillCatalog = true; d.mcpServers[0].skillList = { url: 'https://mcp.example.com/skills/list', open: 'platform' }; }), 'mcpServers[0].skillList.open');
// codex: Codex tabs are given the server too (note 823): the skill catalog only, over http with a token from a page. What
// is wrong in it drops it with a note, and the server stays as it was
{
  const FROM = 'https://mcp.example.com/skills/get/${name}';
  const withCodex = (codex, fn = () => {}) => {
    const r = read(mut((d) => { Object.assign(d.mcpServers[0], { skillCatalog: true, codex }); fn(d); }));
    return [r.ok, r.ok ? r.company.mcpServers[0].codex : r.error, r.notes || []];
  };
  assert.strictEqual(c.mcpServers[0].codex, null, 'none unless the file has it');
  assert.deepStrictEqual(withCodex(null), [true, null, []]);
  assert.deepStrictEqual(withCodex({ instructions: '  Example\'s docs. Look here first. ', skills: { search: 'find_skills', from: FROM } }),
    [true, { instructions: 'Example\'s docs. Look here first.', skills: { search: 'find_skills', from: FROM } }, []]);
  assert.deepStrictEqual(withCodex({}), [true, { instructions: '', skills: null }, []], 'the server alone, with its own instructions');
  assert.deepStrictEqual(withCodex({ instructions: 'x'.repeat(160), skills: null }), [true, { instructions: 'x'.repeat(160), skills: null }, []]);
  const at = 'mcpServers[0].codex', gone = 'codex is ignored';
  for (const [codex, note, fn] of [
    ['yes', `${at}: must be an object; it is ignored`],
    [[], `${at}: must be an object; it is ignored`],
    [{ about: 'x' }, `${at}.about: not one of instructions, skills; ${gone}`],
    [{ instructions: 5 }, `${at}.instructions: must be 1 to 160 characters on one line; ${gone}`],
    [{ instructions: ' ' }, `${at}.instructions: must be 1 to 160 characters on one line; ${gone}`],
    [{ instructions: 'x'.repeat(161) }, `${at}.instructions: must be 1 to 160 characters on one line; ${gone}`],
    [{ instructions: 'a\nb' }, `${at}.instructions: must be 1 to 160 characters on one line; ${gone}`],
    [{ skills: 'find_skills' }, `${at}.skills: must be an object; ${gone}`],
    [{ skills: { search: 'find_skills', from: FROM, to: 'x' } }, `${at}.skills.to: not one of search, from; ${gone}`],
    [{ skills: { from: FROM } }, `${at}.skills.search: must be the name of one of the server's tools; ${gone}`],
    [{ skills: { search: 'find skills', from: FROM } }, `${at}.skills.search: must be the name of one of the server's tools; ${gone}`],
    [{ skills: { search: 'find_skills' } }, `${at}.skills.from: must be an https URL with \${name} in it; ${gone}`],
    [{ skills: { search: 'find_skills', from: 'http://mcp.example.com/${name}' } }, `${at}.skills.from: must be an https URL with \${name} in it; ${gone}`],
    [{ skills: { search: 'find_skills', from: 'https://mcp.example.com/skills' } }, `${at}.skills.from: must be an https URL with \${name} in it; ${gone}`],
    [{ skills: { search: 'find_skills', from: 'https://${name}.example.com/skills' } }, `${at}.skills.from: \${name} must come after the host; ${gone}`],
    [{ skills: { search: 'find_skills', from: FROM + '?t=${token}' } }, `${at}.skills.from: \${token} may appear only in headers or env; ${gone}`],
    [{}, `${at}: only the skill catalog (skillCatalog: true) may have it; it is ignored`, (d) => { delete d.mcpServers[0].skillCatalog; }],
    [{}, `${at}: only a server with a token from a page (connect.kind tokenPage) may have it; it is ignored`,
      (d) => { d.mcpServers[0].connect = { kind: 'none' }; delete d.mcpServers[0].register.headers; }],
  ]) assert.deepStrictEqual(withCodex(codex, fn), [true, null, [note]], JSON.stringify(codex));
  // a server started as a command can't have it, though it is the catalog
  const mail = read(mut((d) => { Object.assign(d.mcpServers[1], { skillCatalog: true, codex: {} }); }));
  assert.deepStrictEqual([mail.ok, mail.company.mcpServers[1].codex, mail.notes], [true, null, ['mcpServers[1].codex: only an http server may have it; it is ignored']]);
}
// secretFilter: Connect your tools puts aw-mcp-filter in front of the server (note 722); a boolean, and true only on a
// server started as a command
assert.strictEqual(c.mcpServers[1].secretFilter, false, 'off unless true');
assert.strictEqual(read(mut((d) => { d.mcpServers[1].secretFilter = true; })).company.mcpServers[1].secretFilter, true);
assert.strictEqual(read(mut((d) => { d.mcpServers[0].secretFilter = false; })).company.mcpServers[0].secretFilter, false, 'false on any server');
assert.strictEqual(read(mut((d) => { d.mcpServers[0].secretFilter = 'yes'; })).error, 'mcpServers[0].secretFilter: must be true or false');
assert.strictEqual(read(mut((d) => { d.mcpServers[0].secretFilter = true; })).error,
  'mcpServers[0].secretFilter: only a server started as a command (stdio) can have the filter');
invalid(mut((d) => { d.mcpServers[0].connect.kind = 'oauth'; }), 'mcpServers[0].connect.kind');
invalid(mut((d) => { delete d.mcpServers[2].connect.doneWhen; }), 'mcpServers[2].connect.doneWhen');
invalid(mut((d) => { d.mcpServers[1].register = { type: 'http', url: 'https://mcp.example.com/mcp' }; }), 'mcpServers[1].register.type');
invalid(mut((d) => { d.mcpServers[1].register.env.X = 'a ${token}'; }), 'mcpServers[1].register');
invalid(mut((d) => { d.gateway.keyPage = 'nope'; }), 'gateway.keyPage');
invalid(mut((d) => { d.gateway.keyCommand = '/usr/local/bin/get-key'; }), 'gateway.keyCommand');
invalid(mut((d) => { d.steps = { talk: '' }; }), 'steps.talk');
invalid(mut((d) => { d.steps = { talk: 3 }; }), 'steps.talk');
invalid(mut((d) => { d.gateway.keyCommand = []; }), 'gateway.keyCommand');
invalid(mut((d) => { d.gateway.keyCommand = ['/x', 3]; }), 'gateway.keyCommand[1]');
invalid(mut((d) => { d.gateway.keyCommand = ['get-key']; }), 'gateway.keyCommand[0]');
invalid(mut((d) => { d.gateway.keyCommand = ['./get-key']; }), 'gateway.keyCommand[0]');
// ${token} only in a tokenPage server's headers or env: never on argv, nor in a URL
invalid(mut((d) => { d.mcpServers[0].register.url = 'https://mcp.example.com/mcp?key=${token}'; }), 'mcpServers[0].register.url');
const stdioToken = (reg) => mut((d) => { d.mcpServers[0].register = reg; });
invalid(stdioToken({ type: 'stdio', command: '/x', args: ['--token', '${token}'] }), 'mcpServers[0].register.args[1]');
invalid(stdioToken({ type: 'stdio', command: '/x/${token}' }), 'mcpServers[0].register.command');
assert.strictEqual(read(stdioToken({ type: 'stdio', command: '/x', env: { TOKEN: '${token}' } })).ok, true, 'a stdio env may hold the token');
invalid(mut((d) => { d.gateway.env.A = 1; }), 'gateway.env.A');
invalid(mut((d) => { d.mcpServers = {}; }), 'mcpServers');
invalid(mut((d) => { d.mcpServers[0].id = 'a b'; }), 'mcpServers[0].id');
invalid(mut((d) => { delete d.mcpServers[0].connect.page; }), 'mcpServers[0].connect.page');
invalid([], 'the file');

// install: a GitHub release's asset per platform, put at `to` (~ expanded); every value that reaches gh's argv checked
const INSTALL = { github: { repo: 'example-org/example-mcp', assets: { 'darwin-arm64': 'example-mcp-darwin-arm64', 'linux-x64': 'example-mcp-linux-x64', 'windows-x64': 'ignored.exe' } }, to: '~/.local/bin/example-mcp' };
const withInstall = (fn) => mut((d) => { d.mcpServers[1].install = clone(INSTALL); if (fn) fn(d.mcpServers[1].install); });
assert.strictEqual(c.mcpServers[1].install, null, 'none by default');
const inst = read(withInstall());
assert.strictEqual(inst.ok, true, inst.error);
assert.deepStrictEqual(inst.company.mcpServers[1].install, { github: { repo: 'example-org/example-mcp', tag: 'latest', assets: { 'darwin-arm64': 'example-mcp-darwin-arm64', 'linux-x64': 'example-mcp-linux-x64' } }, to: '/h/.local/bin/example-mcp' }, 'tag latest by default; an unknown platform ignored');
assert.strictEqual(read(withInstall((i) => { i.github.tag = 'v1.2.3'; })).company.mcpServers[1].install.github.tag, 'v1.2.3');
invalid(withInstall((i) => { i.github.repo = 'example-mcp'; }), 'mcpServers[1].install.github.repo');
invalid(withInstall((i) => { i.github.repo = 'a/b/c'; }), 'mcpServers[1].install.github.repo');
invalid(withInstall((i) => { i.github.repo = '--repo=x/y'; }), 'mcpServers[1].install.github.repo');
invalid(withInstall((i) => { i.github.tag = '--clobber'; }), 'mcpServers[1].install.github.tag');
invalid(withInstall((i) => { i.github.tag = ''; }), 'mcpServers[1].install.github.tag');
invalid(withInstall((i) => { i.github.assets['linux-x64'] = '../x'; }), 'mcpServers[1].install.github.assets.linux-x64');
invalid(withInstall((i) => { i.github.assets['linux-x64'] = '-x'; }), 'mcpServers[1].install.github.assets.linux-x64');
invalid(withInstall((i) => { i.github.assets = []; }), 'mcpServers[1].install.github.assets');
invalid(withInstall((i) => { delete i.github; }), 'mcpServers[1].install.github');
invalid(withInstall((i) => { delete i.to; }), 'mcpServers[1].install.to');
invalid(withInstall((i) => { i.to = 'bin/example-mcp'; }), 'mcpServers[1].install.to');

// unknown keys are ignored
const extra = mut((d) => { d.future = 1; d.mcpServers[0].extra = { a: 1 }; });
assert.strictEqual(read(extra).ok, true);

// title and steps: optional wording for the Get started page
{ const r = read(EXAMPLE); assert.strictEqual(r.company.title, ''); assert.deepStrictEqual(r.company.steps, { email: '', gateway: '', tools: '', talk: '', signIn: '' }); }
{ const r = read({ ...clone(EXAMPLE), title: 'Example Works', steps: { gateway: 'Connect Example Gateway', tools: 'Connect Example tools', other: 1 } });
  assert.strictEqual(r.company.title, 'Example Works');
  assert.deepStrictEqual(r.company.steps, { email: '', gateway: 'Connect Example Gateway', tools: 'Connect Example tools', talk: '', signIn: '' }); }
invalid({ ...clone(EXAMPLE), title: '' }, 'title');
invalid({ ...clone(EXAMPLE), title: 3 }, 'title');
invalid({ ...clone(EXAMPLE), steps: [] }, 'steps');
invalid({ ...clone(EXAMPLE), steps: { gateway: '' } }, 'steps.gateway');
invalid({ ...clone(EXAMPLE), steps: { tools: 5 } }, 'steps.tools');

// a skill with the id of one of Agentic Works' own is dropped with a note; the file stays valid
{
  const own = "is one of Agentic Works' own skills; it is ignored";
  const r = read({ name: 'T', skills: [{ id: 'agentic-works-items', source: 'x' }, { id: 'acme-skill', source: 'skills/acme' }] });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(r.company.skills.map((s) => s.id), ['acme-skill']);
  assert.deepStrictEqual(r.notes, [`skills[0].id: agentic-works-items ${own}`]);
  const twice = read({ name: 'T', skills: [{ id: 'agentic-works-items', source: 'x' }, { id: 'agentic-works-items', source: 'y' }] });
  assert.strictEqual(twice.ok, true, JSON.stringify(twice));
  assert.deepStrictEqual(twice.company.skills, []);
  assert.deepStrictEqual(twice.notes, [`skills[0].id: agentic-works-items ${own}`, `skills[1].id: agentic-works-items ${own}`]);
  assert.strictEqual(read({ name: 'T', skills: [{ id: 'agentic-works-items', source: 'x' }, { id: 'Acme', source: 'y' }] }).ok, false);
  const skillsDir = path.join(__dirname, '..', 'skills');
  const shipped = fs.readdirSync(skillsDir).filter((d) => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))).sort();
  assert.deepStrictEqual(OWN_SKILL_IDS, shipped);
}

// the fields for publishing the company file (note 822)
{
  const r = read({ name: 'Acme', version: 3, parts: { repos: false }, statusBar: true,
    newTabs: { claude: false }, stepsOff: ['secrets'], activityBar: ['search', 'ai'] });
  assert.strictEqual(r.company.version, 3);
  assert.deepStrictEqual(r.company.parts, { repos: false });
  assert.strictEqual(r.company.statusBar, true);
  assert.deepStrictEqual(r.company.newTabs, { claude: false });
  assert.deepStrictEqual(r.company.stepsOff, ['secrets']);
  assert.deepStrictEqual(r.company.activityBar, ['search', 'ai']);
  const d = read({ name: 'Acme' });
  assert.deepStrictEqual([d.company.version, d.company.parts, d.company.statusBar, d.company.stepsOff],
    [0, {}, null, null]);
  assert.deepStrictEqual([d.company.newTabs, d.company.activityBar, d.company.published], [{}, null, null]);
  const bad = read({ name: 'Acme', version: -1, stepsOff: ['github'], parts: { repos: 'no' } });
  assert.ok(bad.ok && bad.company.version === 0 && bad.company.stepsOff === null && bad.notes.length === 3);
  assert.deepStrictEqual(read({ name: 'Acme', stepsOff: [] }).company.stepsOff, []);
  const pub = read({ name: 'Acme', published: { at: '2026-12-20T10:00:00.000Z', by: '1.2.3' } });
  assert.deepStrictEqual(pub.company.published, { at: '2026-12-20T10:00:00.000Z', by: '1.2.3' });
  const more = read({ name: 'Acme', version: 1.5, published: { at: 5 }, statusBar: 'yes',
    newTabs: { claude: 1, codex: true, x: true }, parts: { teams: true, nope: true }, stepsOff: 'email',
    activityBar: ['search', 'git'] });
  assert.ok(more.ok);
  const c = more.company;
  assert.deepStrictEqual([c.version, c.published, c.statusBar, c.stepsOff], [0, null, null, null]);
  assert.deepStrictEqual([c.newTabs, c.parts, c.activityBar], [{ codex: true }, { teams: true }, null]);
  assert.strictEqual(more.notes.length, 8, JSON.stringify(more.notes));
  assert.deepStrictEqual(STEPS_OFF_ALLOWED, ['email', 'secrets', 'skillPack', 'claude', 'tools', 'codebase']);
}

// trimTranscripts: whether big old transcripts are trimmed, and by which limits (note 280), each alone; a bad one is dropped with a note
{
  const trims = (trimTranscripts) => { const r = read({ name: 'Acme', trimTranscripts }); return [r.company.trimTranscripts, r.notes]; };
  assert.deepStrictEqual(trims({ enabled: true, days: 14, megabytes: 50 }), [{ enabled: true, days: 14, megabytes: 50 }, []]);
  assert.deepStrictEqual(trims({ enabled: false }), [{ enabled: false }, []]);
  assert.deepStrictEqual(trims({ days: 7, megabytes: 5 }), [{ days: 7, megabytes: 5 }, []]);
  assert.deepStrictEqual(trims(null), [{}, []]);
  assert.deepStrictEqual(trims(true), [{}, ['trimTranscripts: must be an object; it is ignored']]);
  assert.deepStrictEqual(trims({ enabled: 'yes', days: 6, megabytes: '20', constructor: 9 }), [{}, [
    'trimTranscripts.enabled: must be true or false; it is ignored',
    'trimTranscripts.days: must be a number, 7 or more; it is ignored',
    'trimTranscripts.megabytes: must be a number, 5 or more; it is ignored',
    'trimTranscripts.constructor: not one of enabled, days, megabytes; it is ignored']]);
  // the settings the company's values go to take the same ones
  const of = (k) => require('../package.json').contributes.configuration.flatMap((c) => Object.entries(c.properties)).find(([id]) => id === 'agents.trimTranscripts.' + k)[1];
  assert.deepStrictEqual([of('enabled').type, of('enabled').default], ['boolean', false]);
  assert.deepStrictEqual(['days', 'megabytes'].map((k) => [of(k).type, of(k).minimum, of(k).default]), [['number', TRIM_LEAST.days, 7], ['number', TRIM_LEAST.megabytes, 20]]);
}

// the two copies are identical
const root = path.join(__dirname, '..');
assert.strictEqual(fs.readFileSync(path.join(root, 'src', 'company.js'), 'utf8'), fs.readFileSync(path.join(root, 'parts', 'agents', 'src', 'company.js'), 'utf8'), 'parts/agents/src/company.js is a copy of src/company.js');

console.log('company.test.js passed');
