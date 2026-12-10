'use strict';
// A profile's icon (note 205): the icons, each way's own, the one a profile shows, and the picks file beside the list.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PI = require('../src/profileIcons');

(async () => {
  const WAYS = [['claude', 'signIn'], ['claude', 'gateway'], ['claude', 'apiKey'], ['claude', 'bedrock'], ['codex', 'chatgpt'], ['codex', 'openaiKey'], ['codex', 'bedrock']];
  assert.deepStrictEqual(WAYS.map(([vendor, way]) => PI.wayIcon({ vendor, way })), ['claude', 'claude', 'claude', 'cube', 'codex', 'codex', 'cube']);
  const CUBE = { id: 'cube', name: 'Bedrock', still: { light: 'cube-light.svg', dark: 'cube-dark.svg' }, moving: { light: 'cube-working-light.svg', dark: 'cube-working-dark.svg' } };
  assert.deepStrictEqual([PI.DRAWINGS, PI.drawing('cube'), PI.drawing('claude'), PI.ICONS_FILE], [[CUBE], CUBE, undefined, '~/.config/agentic-works/profile-icons.json']);
  assert.deepStrictEqual([PI.icons(), PI.icons().map(PI.iconName)], [['claude', 'codex', 'cube', 'company'], ['Claude', 'Codex', 'Bedrock', undefined]]);
  PI.DRAWINGS.push({ id: 'globe', name: 'Globe', still: { light: 'g.svg', dark: 'g.svg' }, moving: { light: 'gm.svg', dark: 'gm.svg' } });
  assert.deepStrictEqual([PI.icons(), PI.iconName('globe')], [['claude', 'codex', 'cube', 'globe', 'company'], 'Globe'], 'a later drawing: its entry alone, offered after the cube');
  PI.DRAWINGS.pop();

  const ALL = ['claude', 'codex', 'cube', 'company'];
  const SIGN = { id: 'p-1', vendor: 'claude', way: 'signIn' }, BED = { id: 'p-2', vendor: 'codex', way: 'bedrock' }, CO = { id: 'company', vendor: 'claude', way: 'gateway', company: true };
  const picked = (icon) => ({ 'p-1': { icon } });
  assert.deepStrictEqual([PI.iconFor(SIGN, {}, ALL), PI.iconFor(BED, {}, ALL)], ['claude', 'cube'], 'nothing kept: its way\'s');
  assert.strictEqual(PI.iconFor(SIGN, picked('company'), ALL), 'company', 'its pick');
  assert.strictEqual(PI.iconFor(SIGN, picked('company'), ['claude', 'codex', 'cube']), 'claude', 'a pick not offered here: its way\'s');
  assert.strictEqual(PI.iconFor(SIGN, picked('company'), ['codex', 'cube']), null, 'and that missing too: none');
  assert.strictEqual(PI.iconFor(SIGN, picked('globe'), ALL), 'claude', 'a later build\'s icon: its way\'s');
  assert.deepStrictEqual([PI.iconFor(CO, { company: { icon: 'cube' } }, ALL), PI.iconFor(CO, {}, ['claude', 'cube'])], ['company', 'claude'], 'the company\'s profile: the company\'s mark, else its way\'s');
  assert.strictEqual(PI.iconFor(null, {}, ALL), null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-icons-')), file = path.join(dir, 'agentic-works', 'profile-icons.json');
  const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual(PI.readIconsFile(file), { picks: {}, ok: true }, 'none yet');
  PI.setIcon(file, 'p-1', 'claude', 'claude');
  assert.strictEqual(fs.existsSync(file), false, 'its way\'s picked, nothing kept: nothing written');
  PI.setIcon(file, 'p-1', 'company', 'claude');
  assert.deepStrictEqual([onDisk(), fs.statSync(file).mode & 0o777], [{ 'p-1': { icon: 'company' } }, 0o600]);
  // an entry of a later build: shown as its way's, and kept as it is
  const LATER = { 'p-1': { icon: 'company' }, 'p-9': { icon: 'globe', tint: 'teal' } };
  fs.writeFileSync(file, JSON.stringify(LATER));
  assert.deepStrictEqual(PI.readIconsFile(file), { picks: { 'p-1': { icon: 'company' }, 'p-9': { icon: 'globe' } }, ok: true });
  PI.setIcon(file, 'p-2', 'codex', 'cube');
  assert.deepStrictEqual(onDisk(), Object.assign({}, LATER, { 'p-2': { icon: 'codex' } }), 'another\'s pick: the later entry as it was');
  PI.setIcon(file, 'p-1', 'claude', 'claude');
  assert.strictEqual('p-1' in onDisk(), false, 'its way\'s picked: its entry deleted');
  PI.removeIcon(file, 'p-2'); PI.removeIcon(file, 'p-404');
  assert.deepStrictEqual(onDisk(), { 'p-9': LATER['p-9'] }, 'Remove: its entry deleted, the others kept');
  // entries that name no icon are dropped as read
  fs.writeFileSync(file, JSON.stringify({ a: { icon: 3 }, b: 'cube', c: null, d: { icon: 'cube' } }));
  assert.deepStrictEqual(PI.readIconsFile(file).picks, { d: { icon: 'cube' } });
  // a file that can't be read is never written over
  fs.writeFileSync(file, '{ half written');
  assert.deepStrictEqual(PI.readIconsFile(file), { picks: {}, ok: false });
  assert.throws(() => PI.setIcon(file, 'p-1', 'cube', 'claude'), /can't be read/);
  assert.throws(() => PI.removeIcon(file, 'd'), /can't be read/);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ half written', 'left as it is');
  // a file that parses but isn't an object of entries is the same
  for (const text of ['[]', '"x"', 'null']) {
    fs.writeFileSync(file, text);
    assert.deepStrictEqual(PI.readIconsFile(file), { picks: {}, ok: false }, text);
    assert.throws(() => PI.setIcon(file, 'p-1', 'cube', 'claude'), /can't be read/);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), text, 'left as it is');
  }
  fs.writeFileSync(file, '{ half written');
  // watched: another window's write is told
  let told = 0;
  const w = PI.watchIcons(file, () => { told++; });
  fs.writeFileSync(file, '{}');
  for (let i = 0; i < 200 && !told; i++) await new Promise((r) => setTimeout(r, 10));
  w.close();
  assert(told > 0, 'a write told');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('profileIcons OK');
})().catch((e) => { console.error(e); process.exit(1); });
