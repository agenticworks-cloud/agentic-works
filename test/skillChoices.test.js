'use strict';
// The user's choice of the company's skills (src/skillChoices.js, copied byte for byte to parts/agents/src/skillChoices.js):
// ~/.config/agentic-works/skill-choices.json, { skills: { <id>: true|false } }, only for a skill whose choice differs
// from the company file's default; what is on is the choice, else the default.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('../src/skillChoices');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-choices-'));
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
const file = path.join(home, C.CHOICES);
const skills = [{ id: 'core-one', source: '/a', default: true }, { id: 'extra', source: '/b', default: false }];

// nothing chosen: the defaults
assert.deepStrictEqual(C.readChoices(home), {});
assert.deepStrictEqual(C.split(skills, {}), { on: [skills[0]], off: ['extra'] });
// a change kept only where it differs from the default; turned back, forgotten
C.choose(home, skills, { extra: true, 'core-one': false });
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { skills: { 'core-one': false, extra: true } });
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
assert.deepStrictEqual(C.split(skills, C.readChoices(home)), { on: [skills[1]], off: ['core-one'] });
C.choose(home, skills, { 'core-one': true });
assert.deepStrictEqual(C.readChoices(home), { extra: true });
// an id the company file doesn't list is not written; one already kept for a skill since dropped is kept
C.choose(home, skills, { 'not-listed': true });
assert.deepStrictEqual(C.readChoices(home), { extra: true });
fs.writeFileSync(file, JSON.stringify({ skills: { gone: true, extra: true } }));
C.choose(home, skills, { 'core-one': false });
assert.deepStrictEqual(C.readChoices(home), { gone: true, extra: true, 'core-one': false });
// anything malformed is dropped as it is read
fs.writeFileSync(file, JSON.stringify({ skills: { extra: 'yes', 'Bad Id': true, 'core-one': false } }));
assert.deepStrictEqual(C.readChoices(home), { 'core-one': false });
fs.writeFileSync(file, 'not json');
assert.deepStrictEqual(C.readChoices(home), {});
// a company's skill catalog (a company file's MCP server marked skillCatalog): on unless turned off; kept beside the
// skills, each write keeping the other
fs.rmSync(file, { force: true });
assert.deepStrictEqual(C.readCatalogs(home), {});
assert.strictEqual(C.catalogOn('acme-mcp', {}), true);
C.choose(home, skills, { extra: true });
C.chooseCatalog(home, 'acme-mcp', false);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { skills: { extra: true }, catalogs: { 'acme-mcp': false } });
assert.strictEqual(C.catalogOn('acme-mcp', C.readCatalogs(home)), false);
C.choose(home, skills, { 'core-one': false });
assert.deepStrictEqual(C.readCatalogs(home), { 'acme-mcp': false });
C.chooseCatalog(home, 'acme-mcp', true);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { skills: { extra: true, 'core-one': false } });
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
assert.throws(() => C.chooseCatalog(home, 'Bad Id', false), /catalog id/);
fs.writeFileSync(file, JSON.stringify({ catalogs: { ok_1: false, 'a b': false, x: 'no' } }));
assert.deepStrictEqual(C.readCatalogs(home), { ok_1: false });
// the agents part's copy is this file
const root = path.join(__dirname, '..');
assert.strictEqual(fs.readFileSync(path.join(root, 'src', 'skillChoices.js'), 'utf8'), fs.readFileSync(path.join(root, 'parts', 'agents', 'src', 'skillChoices.js'), 'utf8'), 'parts/agents/src/skillChoices.js is a copy of src/skillChoices.js');
console.log('skillChoices OK');
