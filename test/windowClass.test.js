'use strict';
// The dock (docs/notes/107): the launcher's SNAP_INSTANCE_NAME, and the CHROME_DESKTOP VS Code made of it, are dropped
// from the extension host's environment, so what Agentic Works starts (the agents, the helpers, an Electron program)
// does not carry the name of its windows.
const assert = require('node:assert');
const { dropWindowClassName } = require('../src/windowClass');

// started by the launcher: both dropped
const launched = { HOME: '/h', SNAP_INSTANCE_NAME: 'acme-works', CHROME_DESKTOP: 'acme-works_code.desktop' };
assert.strictEqual(dropWindowClassName(launched), true);
assert.deepStrictEqual(launched, { HOME: '/h' });

// a CHROME_DESKTOP not made of it is not this one's to drop
const other = { SNAP_INSTANCE_NAME: 'acme-works', CHROME_DESKTOP: 'other.desktop' };
assert.strictEqual(dropWindowClassName(other), true);
assert.deepStrictEqual(other, { CHROME_DESKTOP: 'other.desktop' });

// a snap's (snapd sets SNAP with it): kept
const snap = { SNAP: '/snap/code/123', SNAP_INSTANCE_NAME: 'code', CHROME_DESKTOP: 'code_code.desktop' };
assert.strictEqual(dropWindowClassName(snap), false);
assert.deepStrictEqual(snap, { SNAP: '/snap/code/123', SNAP_INSTANCE_NAME: 'code', CHROME_DESKTOP: 'code_code.desktop' });

// none: nothing to do, VS Code's own CHROME_DESKTOP included
const plain = { HOME: '/h', CHROME_DESKTOP: 'com.microsoft.VSCode.desktop' };
assert.strictEqual(dropWindowClassName(plain), false);
assert.deepStrictEqual(plain, { HOME: '/h', CHROME_DESKTOP: 'com.microsoft.VSCode.desktop' });

console.log('windowClass.test.js passed');
