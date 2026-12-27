'use strict';
// What an Always allowed for the rest of the session, as it is kept to go along to another account (note 232).
// a run that stops before it prints 'SESSION GRANTS OK' fails
process.exitCode = 1;
const assert = require('assert');
const { addGrants, grantedPermissions } = require('../src/sessionGrants');

const rule = (toolName, ruleContent, more) => ({ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName, ...(ruleContent ? { ruleContent } : {}) }], ...more });
const got = addGrants(null, [rule('Read', '//data/**'), rule('Bash', 'echo (x)'), rule('WebSearch'), { type: 'addDirectories', destination: 'session', directories: ['/data'] }, { type: 'setMode', destination: 'session', mode: 'acceptEdits' }]);
assert.deepStrictEqual(got, { rules: ['Read(//data/**)', 'Bash(echo \\(x\\))', 'WebSearch'], folders: ['/data'] });
assert.deepStrictEqual(addGrants(got, [rule('WebSearch')]), got, 'once');
for (const u of [[rule('Bash', 'ls', { destination: 'localSettings' })], [rule('Bash', 'ls', { behavior: 'deny' })], [{ type: 'setMode', destination: 'session', mode: 'acceptEdits' }], undefined]) assert.strictEqual(addGrants(null, u), null);
assert.deepStrictEqual(grantedPermissions(got, { model: 'x', permissions: { allow: ['Glob'], deny: ['Bash(rm:*)'] } }), { allow: ['Glob', ...got.rules], deny: ['Bash(rm:*)'], additionalDirectories: ['/data'] });
assert.deepStrictEqual(grantedPermissions(got, undefined), { allow: got.rules, additionalDirectories: ['/data'] });
assert.strictEqual(grantedPermissions(null, { permissions: { allow: ['Glob'] } }), null);

// a backslash in a rule's content is doubled before the parentheses are given theirs: what Claude Code suggests for a
// folder named `data (old)` has backslashes already (2.1.357)
assert.deepStrictEqual(addGrants(null, [rule('Read', '//data \\(old\\)/**')]).rules, ['Read(//data \\\\\\(old\\\\\\)/**)']);

// only an ask to add, for the session: no other destination, type or behavior, whatever it carries
for (const u of [
  [{ type: 'addDirectories', destination: 'localSettings', directories: ['/x'] }],
  [rule('Bash', 'ls', { type: 'removeRules' })], [rule('Bash', 'ls', { type: 'replaceRules' })], [rule('Bash', 'ls', { behavior: 'ask' })],
  [{ type: 'removeDirectories', destination: 'session', directories: ['/x'] }], [null], [], {},
]) assert.strictEqual(addGrants(null, u), null, JSON.stringify(u));

// all of each list is taken, after what was had; nothing given is changed; with nothing new it is the one given
const freeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };
const had = freeze({ rules: ['Glob'], folders: ['/a'] });
const more = freeze([{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'Read' }, { toolName: 'Grep' }] },
  { type: 'addDirectories', destination: 'session', directories: ['/b', '/c'] }]);
assert.deepStrictEqual(addGrants(had, more), { rules: ['Glob', 'Read', 'Grep'], folders: ['/a', '/b', '/c'] });
assert.strictEqual(addGrants(had, [rule('Glob'), { type: 'addDirectories', destination: 'session', directories: ['/a'] }]), had);
assert.deepStrictEqual(addGrants(had, [{ type: 'addDirectories', destination: 'session', directories: ['/b'] }]).folders, ['/a', '/b'], 'a folder alone is new');

// what doesn't have the shape expected is passed over, never thrown: Claude Code waits for the answer meanwhile
const list = (type, more) => ({ type, behavior: 'allow', destination: 'session', ...more });
for (const u of [
  list('addRules'), list('addRules', { rules: 'Bash' }), list('addRules', { rules: [null, {}, { toolName: '' }, { toolName: 7 }, { toolName: 'Bash', ruleContent: 7 }] }),
  list('addDirectories'), list('addDirectories', { directories: '/x' }), list('addDirectories', { directories: [null, 7, ''] }),
]) assert.strictEqual(addGrants(null, [u]), null, JSON.stringify(u));
assert.deepStrictEqual(addGrants(null, [list('addRules', { rules: [{}, { toolName: 'Read' }] }), list('addDirectories', { directories: [7, '/b'] })]), { rules: ['Read'], folders: ['/b'] });

// the launch's own permissions are all there, what was granted after them, and the settings, shared with other
// launches, are not changed
const settings = freeze({ model: 'x', permissions: { defaultMode: 'default', additionalDirectories: ['/kept'] } });
assert.deepStrictEqual(grantedPermissions(had, settings), { defaultMode: 'default', allow: ['Glob'], additionalDirectories: ['/kept', '/a'] });
assert.deepStrictEqual(grantedPermissions({ rules: ['Glob'], folders: [] }, {}), { allow: ['Glob'] });
assert.deepStrictEqual(grantedPermissions({ rules: [], folders: ['/a', '/b'] }, undefined), { additionalDirectories: ['/a', '/b'] });

process.exitCode = 0;
console.log('SESSION GRANTS OK');
