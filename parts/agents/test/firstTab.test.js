'use strict';
// The tab an installer's first start opens (design 230): on the profile a new tab starts on, of a vendor that can
// answer.
const assert = require('assert');
const { chooseFirstTab } = require('../src/firstTab');

const ready = (id) => ({ id, ready: true }), signedOut = (id) => ({ id, ready: false });
for (const [o, want, why] of [
  [{ claude: ready('p-0'), codex: ready('p-c') }, { kind: 'claude', profile: 'p-0' }, 'a ready Claude profile: a Claude tab on it, before Codex'],
  [{ claude: ready('company'), codex: null }, { kind: 'claude', profile: 'company' }, 'the company\'s, ready: a Claude tab on it'],
  [{ claude: null, codex: ready('p-c') }, { kind: 'codex', profile: 'p-c' }, 'no Claude profile, a ready Codex one: Codex'],
  [{ claude: signedOut('p-0'), codex: ready('p-c') }, { kind: 'codex', profile: 'p-c' }, 'Claude\'s not ready, Codex\'s ready: Codex'],
  [{ claude: signedOut('p-0'), codex: signedOut('p-c') }, { kind: 'claude', profile: null }, 'neither ready: a Claude tab with no profile, which opens Add'],
  [{ claude: null, codex: null }, { kind: 'claude', profile: null }, 'no profile at all: the same'],
  [undefined, { kind: 'claude', profile: null }, 'no answers at all'],
]) assert.deepStrictEqual(chooseFirstTab(o), want, why);

console.log('firstTab tests passed');
