'use strict';
// Which branch a repo's tab starts on, and which branches its chooser offers.
const assert = require('assert');
const { THREE, startBranch, choicesOf, settle } = require('../src/repoBranch.js');
const { GitHubError } = require('../src/github.js');

(async () => {
  assert.deepStrictEqual(THREE, ['main', 'develop', 'master']);
  assert.strictEqual(startBranch({ kept: 'release', bases: [{ name: 'develop', count: 12 }], defaultBranch: 'main' }), 'release');
  assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }], defaultBranch: 'main' }), 'develop');
  assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'b', count: 3 }, { name: 'main', count: 3 }], defaultBranch: 'main' }), 'main', 'a tie: the default');
  assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'b', count: 3 }, { name: 'a', count: 3 }], defaultBranch: 'main' }), 'a', 'then the name first in order');
  assert.strictEqual(startBranch({ kept: null, bases: [], defaultBranch: 'trunk' }), 'trunk');
  assert.strictEqual(startBranch({ kept: null, bases: null, defaultBranch: 'trunk' }), 'trunk', 'the counts unread');
  assert.strictEqual(startBranch({ kept: 'a b', bases: null, defaultBranch: null }), null);
  assert.deepStrictEqual(choicesOf({ present: ['develop', 'main'], bases: [{ name: 'develop', count: 12 }, { name: 'release', count: 2 }, { name: 'main', count: 1 }],
    defaultBranch: 'trunk', kept: 'old', current: 'hotfix' }),
    [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }, { name: 'release', count: 2 }, { name: 'trunk', count: 0 }, { name: 'old', count: 0 }, { name: 'hotfix', count: 0 }]);
  assert.deepStrictEqual(choicesOf({ present: [], bases: null, defaultBranch: 'trunk', kept: null, current: 'trunk' }), [{ name: 'trunk', count: 0 }]);

  assert.deepStrictEqual(choicesOf({ present: ['main'], bases: [{ name: 'a b', count: 5 }, { name: 'main', count: 3 }], defaultBranch: 'x..y', kept: 'main', current: 'main' }),
    [{ name: 'main', count: 3 }], 'no name that is no branch, and each name once');
  assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'a b', count: 9 }, { name: 'develop', count: 2 }], defaultBranch: 'main' }), 'develop', 'a top base that is no branch is skipped');
  assert.strictEqual(startBranch({ kept: null, bases: [], defaultBranch: 'x..y' }), null, 'a default that is no branch');

  const fake = (o = {}) => ({
    getRepo: async () => { if (o.repo instanceof Error) throw o.repo; return o.repo || { defaultBranch: 'main' }; },
    hasBranch: async (owner, repo, name) => { const v = (o.has || {})[name]; if (v instanceof Error) throw v; return v === true; },
  });
  const S = (client, rest) => settle({ client, repo: 'acme/widgets', account: 'lee', kept: null, current: null, bases: [], ...rest });
  assert.deepStrictEqual(await S(fake({ has: { main: true, develop: true } }), { bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }] }),
    { branch: 'develop', missing: false, choices: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }], error: null });
  const gone = await S(fake({ has: { main: true } }), { kept: 'develop' });
  assert.deepStrictEqual([gone.branch, gone.missing, gone.choices.map((c) => c.name)], ['develop', true, ['main', 'develop']], 'kept, and gone: stays on it');
  assert.strictEqual((await S(fake({ has: { develop: new GitHubError('other', 0, 'down') } }), { kept: 'develop' })).missing, false, 'a failed reading is not missing');
  assert.deepStrictEqual(await S(fake({ repo: new GitHubError('notFound', 404, 'Not Found') }), { kept: 'develop' }),
    { branch: 'develop', missing: false, choices: [{ name: 'develop', count: 0 }], error: null }, 'the repo unreadable: its kept branch is not called missing');
  // an empty repo: GitHub reads it, its default branch main, but answers 404 for every branch. The default is never
  // called missing, on opening (main kept) or on a refresh (main shown); a kept branch that is not the default still is
  const empty = fake({ repo: { defaultBranch: 'main' }, has: {} });
  const onMain = { branch: 'main', missing: false, choices: [{ name: 'main', count: 0 }], error: null };
  assert.deepStrictEqual(await S(empty, { kept: 'main' }), onMain, 'an empty repo, opening with main kept');
  assert.deepStrictEqual(await S(empty, { kept: 'main', current: 'main' }), onMain, 'an empty repo, a refresh with main kept');
  assert.deepStrictEqual(await S(empty, { current: 'main' }), onMain, 'an empty repo, a refresh with nothing kept');
  assert.deepStrictEqual(await S(empty, { kept: 'develop' }),
    { branch: 'develop', missing: true, choices: [{ name: 'main', count: 0 }, { name: 'develop', count: 0 }], error: null }, 'an empty repo, develop kept');
  assert.strictEqual((await S(fake({ has: { main: true, hotfix: true } }), { kept: 'main', current: 'hotfix', bases: [{ name: 'main', count: 9 }] })).branch, 'hotfix');
  assert.deepStrictEqual(await S(fake({ repo: { defaultBranch: 'trunk' } }), {}), { branch: 'trunk', missing: false, choices: [{ name: 'trunk', count: 0 }], error: null });
  assert.deepStrictEqual(await S(fake({ repo: new GitHubError('other', 0, 'Could not reach GitHub: down') }), { bases: null }),
    { branch: null, missing: false, choices: [], error: { kind: 'other', message: 'Could not reach GitHub: down' } });
  const ssoUrl = 'https://github.com/orgs/acme/sso?authorization_request=1';
  assert.deepStrictEqual((await S(fake({ repo: new GitHubError('sso', 403, 'x', { ssoUrl }) }), { bases: null })).error,
    { kind: 'sso', message: 'acme needs SSO authorization.', url: ssoUrl }, 'behind SSO: why, with the link');
  console.log('REPO BRANCH OK');
})().catch((e) => { console.error(e); process.exit(1); });
