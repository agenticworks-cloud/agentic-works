'use strict';
// The repo tab's page (note 520, "The PR list" and "The PR page"): what it draws and what a click on it means.
// Everything from GitHub is escaped, except PR text, which the host has cleaned and the page draws as given.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const R = require('../media/repo.js');
const { SPLASH, CUBE } = require('../../../test/chatIconOffer');

const NOW = Date.parse('2026-11-28T08:00:00Z');
const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H;
const at = (ms) => new Date(NOW - ms).toISOString();
// what a person reads: the tags out, the entities back
const txt = (h) => h.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, '\'').replace(/&amp;/g, '&');

const PULLS = [
  { number: 48, title: 'Retry the upload when the bucket answers 503', author: 'mina', updatedAt: at(2 * H),
    url: 'https://github.com/acme/widgets/pull/48', state: { text: 'checks 3/5', dot: 'running' } },
  { number: 45, title: 'Cache the <b>token</b> per account', author: 'lee', updatedAt: at(3 * H),
    url: 'https://github.com/acme/widgets/pull/45', state: { text: 'changes requested', dot: 'red' } },
];
const TRACKED = { text: 'changes requested', dot: 'red', actionKind: 'prompt', extraText: null, busy: false, busyText: null, error: null };
const PAGE = {
  number: 45, title: 'Cache the token per account', url: 'https://github.com/acme/widgets/pull/45', state: 'OPEN',
  isDraft: false, author: 'lee', createdAt: at(30 * H), updatedAt: at(3 * H), mergedBy: null, base: 'main',
  head: 'token-cache', additions: 84, deletions: 12, changedFiles: 5, bodyHtml: '<p>Keeps one token per account.</p>',
  commits: { headlines: ['Cache the token per account', 'Drop the cache on a 401'], total: 2 },
  timeline: [
    { kind: 'comment', login: 'review-bot', at: at(28 * H), state: null, bodyHtml: '<p>Auto-review: approved.</p>', lines: [] },
    { kind: 'review', login: 'mina', at: at(3 * H), state: 'CHANGES_REQUESTED', bodyHtml: '<p>The cache never forgets.</p>',
      lines: [{ path: 'src/token.js', line: 42, bodyHtml: '<p>Drop the entry here too.</p>' }] },
    { kind: 'review', login: 'review-bot', at: at(2 * H), state: 'APPROVED', bodyHtml: '<p>Fine.</p>', lines: [] },
    { kind: 'review', login: 'mina', at: at(90 * M), state: 'COMMENTED', bodyHtml: '<p>One more thing.</p>', lines: [] },
    { kind: 'review', login: 'lee', at: at(5 * M), state: 'DISMISSED', bodyHtml: '<p>Old.</p>', lines: [] },
  ],
  earlier: 0,
  checks: { total: 6, passed: 6, failed: 0, running: 0 },
  reviewers: [{ login: 'mina', state: 'CHANGES_REQUESTED' }, { login: 'review-bot', state: 'APPROVED' }],
  line: { text: 'changes requested', dot: 'red' },
  tracked: TRACKED,
  chat: true,
};
const pg = (over) => ({ ...PAGE, ...over });
const pull = (over, login = 'lee', busy = null) => R.pullHtml({ kind: 'pull', page: pg(over), login, busy }, NOW);
const rl = (over, login = 'lee', busy = null) => R.reviewLine(pg(over), login, busy);

// ---- ago
assert.strictEqual(R.ago(at(30 * S), NOW), 'just now');
assert.strictEqual(R.ago(at(M), NOW), 'a minute ago');
assert.strictEqual(R.ago(at(5 * M), NOW), '5 minutes ago');
assert.strictEqual(R.ago(at(H), NOW), 'an hour ago');
assert.strictEqual(R.ago(at(3 * H), NOW), '3 hours ago');
assert.strictEqual(R.ago(at(30 * H), NOW), 'yesterday');
assert.strictEqual(R.ago(at(4 * D), NOW), '4 days ago');
assert.strictEqual(R.ago(at(9 * D), NOW), 'last week');
assert.strictEqual(R.ago(at(20 * D), NOW), '2 weeks ago');
const d40 = at(40 * D);
assert.strictEqual(R.ago(d40, NOW), new Date(d40).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
assert.ok(!R.ago(d40, NOW).includes('2026'));
const old = '2025-03-02T12:00:00Z';
assert.strictEqual(R.ago(old, NOW), new Date(old).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
assert.ok(R.ago(old, NOW).endsWith(', 2025'));
assert.strictEqual(R.ago(at(-5 * M), NOW), 'just now', 'a clock a little ahead');
assert.strictEqual(R.ago('not a time', NOW), '');

// ---- the header
const one = R.headerHtml({ repo: 'acme/widgets', place: '/git/widgets · main', copies: ['/git/widgets'], copy: '/git/widgets' }, false);
assert.ok(one.includes('acme/widgets') && one.includes('/git/widgets · main'));
assert.ok(/<button[^>]*data-act="refresh"/.test(one));
assert.ok(/data-act="github" data-what="repo"[^>]*>Open on GitHub ↗</.test(one));
// the path and branch go on a line of their own under the repo's name (Sean, 2026-11-29: "it looks very cramped")
assert.ok(/<div class="name"><span class="repo">acme\/widgets<\/span><span class="place">\/git\/widgets · main<\/span><\/div>/.test(one),
  'the name and the place are one block, the place under the name');
assert.ok(!one.includes('<select'), 'one copy: no chooser');
assert.ok(!R.headerHtml({ repo: 'acme/widgets', place: '/git/widgets · main', copies: ['/git/widgets'], copy: '/git/widgets' }, true)
  .includes('Open on GitHub'), 'on a PR the PR has its own');
const ghOnly = R.headerHtml({ repo: 'acme/gears', place: 'only on GitHub', copies: [], copy: null }, false);
assert.ok(ghOnly.includes('only on GitHub') && !ghOnly.includes('<select'));
const two = R.headerHtml({ repo: 'acme/widgets', place: '/git/widgets-2 · fix', copies: ['/git/widgets', '/git/widgets-2'], copy: '/git/widgets-2' }, false);
assert.ok(/<select[^>]*data-act="copy"/.test(two));
assert.ok(/<option value="\/git\/widgets">\/git\/widgets<\/option>/.test(two));
assert.ok(/<option value="\/git\/widgets-2" selected>\/git\/widgets-2<\/option>/.test(two));
assert.ok(txt(two).includes(' · fix'), 'the chosen copy\'s branch');
const badHead = R.headerHtml({ repo: 'acme/<b>', place: '<i>x</i>', copies: ['/a<b>', '/b"c'], copy: '/a<b>' }, false);
assert.ok(!/<b>|<i>/.test(badHead) && badHead.includes('acme/&lt;b&gt;') && badHead.includes('/b&quot;c'));
assert.ok(R.headerHtml({ repo: 'a/b', place: 'p', copies: ['/git/a"b & <c>', '/x'], copy: '/x' }, false)
  .includes('value="/git/a&quot;b &amp; &lt;c&gt;"'), 'a path in a value is escaped');
// the chosen copy's pin and Check Out Another Copy, which its row in the sidebar no longer has (Sean, 2026-12-22, of the
// row's three buttons: "they hide the branch selection combo. do we want to combine the 3 and handle that in the main
// window tab?"): first of the header's buttons, on a PR's or a commit's page too, drawn and named as the sidebar's
{
  const P = require('../media/page.js');
  const here = { repo: 'acme/widgets', place: '/git/widgets · main', copies: ['/git/widgets'], copy: '/git/widgets' };
  const acts = (h, onPr = false) => [...R.headerHtml(h, onPr).matchAll(/data-act="(\w+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(acts({ ...here, pinned: true }), ['removeRecent', 'checkout', 'refresh', 'github']);
  assert.deepStrictEqual(acts({ ...here, pinned: false }), ['addRecent', 'checkout', 'refresh', 'github']);
  assert.deepStrictEqual(acts({ ...here, pinned: true }, true), ['removeRecent', 'checkout', 'refresh'], 'on a PR');
  // neither when the host doesn't say whether it is pinned: no copy here, or no row for the repo under an account
  for (const pinned of [undefined, null, 'true', 1]) assert.deepStrictEqual(acts({ ...here, pinned }), ['refresh', 'github'], String(pinned));
  const icon = (attrs, title, svg) => `<button type="button" class="link icon" ${attrs} title="${title}" aria-label="${title}">${svg}</button>`;
  const inIt = R.headerHtml({ ...here, pinned: true }, false), out = R.headerHtml({ ...here, pinned: false }, false);
  assert.ok(inIt.includes(icon('data-act="removeRecent" data-path="/git/widgets"', 'Remove from Recent', P.ICONS.unpin)), inIt);
  assert.ok(out.includes(icon('data-act="addRecent" data-path="/git/widgets"', 'Add to Recent', P.ICONS.pin)), out);
  for (const h of [inIt, out]) assert.ok(h.includes(icon('data-act="checkout"', 'Check Out Another Copy', P.ICONS.cloud)), h);
  // of several copies, the pin is the chosen one's, its path escaped
  const odd = '/git/a"b & <c>';
  assert.ok(R.headerHtml({ repo: 'a/b', place: odd, copies: ['/x', odd], copy: odd, pinned: true }, false).includes('data-act="removeRecent" data-path="/git/a&quot;b &amp; &lt;c&gt;"'));
  // the buttons are one group, which goes to a line of its own in a narrow tab, so they don't squeeze the repo's name
  assert.ok(/<\/div><div class="acts"><button[^>]*data-act="removeRecent".*<\/button><\/div><\/header>$/.test(inIt), inIt);
  const css = fs.readFileSync(path.join(__dirname, '..', 'media', 'repo.css'), 'utf8');
  const rule = (sel) => (css.match(new RegExp(`(?:^|\\n)${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`)) || [])[1] || '';
  assert.match(rule('.head'), /display: flex; flex-wrap: wrap;/);
  assert.match(rule('.head .name'), /flex: 1 1 14em;/, 'the room the name asks for before the buttons leave its line');
  // narrower still, Open on GitHub ↗ goes whole to a line under the icons, and the chooser of copies, which says whose pin
  // it is, is cut to the tab's width, its arrow in sight and off its text
  assert.match(rule('.head .acts'), /display: flex; flex-wrap: wrap;/);
  assert.match(rule('.head .acts .link'), /white-space: nowrap;/);
  assert.match(rule('select.copy'), /max-width: 100%; text-overflow: ellipsis;/);
}

// Add to Window (note 510), for a copy the host says is in none of the window's folders: in words, after the refresh, on
// a PR's page too, naming its copy as the pin does, with no tooltip, which would cover the box it opens. The box is the
// one Delete… asks in (media/deletebox.js), on a line of its own under the buttons, and only for the copy asked about
{
  const DB = require('../media/deletebox.js');
  const odd = '/git/a"b & <c>';
  const add = { title: 'Add ~/git/<b> to this window?', lines: ['One & <i>.', 'Two.'] };
  const here = { repo: 'acme/widgets', place: odd, copies: [odd], copy: odd, pinned: false, add };
  const acts = (h, onPr = false) => [...R.headerHtml(h, onPr).matchAll(/data-act="(\w+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(acts(here), ['addRecent', 'checkout', 'refresh', 'addToWindow', 'github']);
  assert.deepStrictEqual(acts({ ...here, pinned: undefined }, true), ['refresh', 'addToWindow'], 'on a PR, of a repo with no row');
  for (const none of [undefined, null]) assert.ok(!R.headerHtml({ ...here, add: none }, false, odd).includes('Window'), String(none));
  const plain = R.headerHtml(here, false);
  const word = '<button type="button" class="link" data-act="addToWindow" data-path="/git/a&quot;b &amp; &lt;c&gt;">Add to Window</button>';
  assert.ok(plain.includes(word), plain);
  assert.strictEqual(R.headerHtml({ ...here, add: null }, false), plain.replace(word, ''), 'without it, nothing in its place');
  const box = `<div class="asks">${DB.deleteBoxHtml({ token: 0, state: 'asks', ...add, yes: 'Add to Window' }, { indent: null })}</div>`;
  const asked = R.headerHtml(here, false, odd);
  assert.ok(asked.endsWith(`</button></div>${box}</header>`), asked);
  assert.ok(box.includes('One &amp; &lt;i&gt;.') && box.includes('data-del="go">Add to Window<') && !box.includes('style='), box);
  assert.strictEqual(asked.replace(box, ''), plain, 'the rest as it was');
  for (const [h, on] of [[here, '/git/widgets'], [here, null], [{ ...here, add: { ...add, lines: [] } }, odd], [{ ...here, add: null }, odd]]) assert.ok(!R.headerHtml(h, false, on).includes('delbox'));
  const both = R.headerHtml({ ...here, behind: { text: '3 commits behind', pulling: false, why: { text: 'Not pulled.', items: [], more: 0, last: '' } } }, false, odd);
  assert.ok(both.includes(`${box}<div class="pullbox">`), 'over why the ↓ could not pull');
  const style = (f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8').replace(/\/\*[^]*?\*\//g, '');
  const rule = (sel, f = 'repo.css') => (style(f).match(new RegExp(`(?:^|\\n)${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`)) || [])[1] || '';
  assert.match(rule('.asks'), /flex: 1 0 100%; display: flex; justify-content: flex-end;/, 'a line of its own, the box at its right, under the button');
  assert.match(rule('.asks .delbox'), /max-width: 34em; margin: 0; box-sizing: border-box;/, 'no wider than its words, nor than the tab');
  // where the two buttons don't fit side by side, as in a side bar of 190 px, they stand over each other, neither cut in a word
  assert.match(rule('.dbtns', 'deletebox.css'), /display: flex; flex-wrap: wrap; justify-content: flex-end;/);
  assert.match(rule('.dbtn', 'deletebox.css'), /white-space: nowrap;/);
  // what the box's styles say of a class by itself is not said of one of the tab's own
  const bare = new Set([...style('deletebox.css').matchAll(/(?:^|[,}])\s*(?:input)?\.([a-z]+)/g)].map((m) => m[1]));
  assert.ok(bare.has('dline') || bare.has('dtitle'), 'found');
  for (const f of ['repo.js', 'switches.js']) {
    const used = [...fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8').matchAll(/class="([^"$]*)/g)].flatMap((m) => m[1].split(' ')).filter((c) => bare.has(c));
    assert.deepStrictEqual(used, [], f);
  }
}

// the ↓ that pulls (note 510, "The arrow that pulls"): after the chosen copy's branch, with how far behind it is written
// out, naming its copy as the pin does; pulling… in its place while it does
{
  const P = require('../media/page.js');
  const here = { repo: 'acme/widgets', place: '/git/widgets · main', copies: ['/git/widgets'], copy: '/git/widgets' };
  const b = { text: '3 commits behind', pulling: false, why: null };
  const head = (o, h = here, onPr = false) => R.headerHtml({ ...h, behind: { ...b, ...o } }, onPr);
  const arrow = (dir, text = '3 commits behind') => `<button type="button" class="link" data-act="pullBranch" data-path="${dir}" title="Click to pull">${P.ICONS.down}${text}</button>`;
  assert.ok(head().includes(`<span class="place">/git/widgets · main ${arrow('/git/widgets')}</span>`), head());
  assert.ok(head({}, here, true).includes(arrow('/git/widgets')), 'on a PR too');
  assert.ok(!/pullBranch|behind|pullbox/.test(R.headerHtml(here, false)), 'nothing to get: none');
  const busy = head({ pulling: true });
  assert.ok(busy.includes('<span class="place">/git/widgets · main · pulling…</span>') && !/pullBranch|behind/.test(busy), busy);
  // of several copies the chosen one's, after the chooser and its branch; the branch's name on GitHub and the path escaped
  const odd = '/git/a"b & <c>';
  const several = head({ text: '3 commits behind <b>' }, { ...here, place: `${odd} · fix`, copies: ['/git/widgets', odd], copy: odd });
  assert.ok(several.includes(`</select> · fix ${arrow('/git/a&quot;b &amp; &lt;c&gt;', '3 commits behind &lt;b&gt;')}</span>`), several);
  // why it could not pull, in a box in the header, which stays in sight when the tab is scrolled: under the name and the
  // buttons, on a line of its own, with an × at its right; line for line what the sidebar's box says
  const why = { text: 'Not pulled: feat/<b> has 7 commits of its own.', items: ['4e2f9a1 a <b>', '9c8b7a6 b'], more: 5, last: 'Nothing here was changed.' };
  const boxed = head({ why }), box = (/<div class="pullbox">.*(?=<\/header>$)/.exec(boxed) || [''])[0];
  assert.ok(boxed.includes('</div><div class="pullbox">') && boxed.includes(arrow('/git/widgets')), boxed);
  assert.ok(box.startsWith('<div class="pullbox"><button type="button" class="link icon" data-act="closePull" data-path="/git/widgets" title="Close" aria-label="Close">×</button>'), box);
  const lines = (h) => h.split(/<[^>]*>/).filter((x) => x && x !== '×');
  assert.deepStrictEqual(lines(box), ['Not pulled: feat/&lt;b&gt; has 7 commits of its own.', '4e2f9a1 a &lt;b&gt;', '9c8b7a6 b', 'and 5 more', why.last]);
  for (const w of [why, { ...why, more: 0 }, { ...why, items: [], more: 0 }, { ...why, more: 0, last: '' }]) {
    const other = head({ why: w });
    assert.ok(!other.includes('<div></div>'), other);
    assert.deepStrictEqual(lines(other.slice(other.indexOf('<div class="pullbox">'))), lines(P.pullBoxHtml({ id: 'r' }, { at: 'r', why: w }, 0)));
  }
  assert.ok(!head().includes('pullbox'));
  const css = fs.readFileSync(path.join(__dirname, '..', 'media', 'repo.css'), 'utf8');
  const rule = (css.match(/(?:^|\n)\.pullbox \{([^}]*)\}/) || [])[1] || '';
  assert.match(rule, /flex: 1 0 100%;/, 'a line of its own');
  assert.match(rule, /max-height: 50vh; overflow-y: auto;/, 'the header never fills the tab');
  assert.match(rule, /overflow-wrap: anywhere;/);
  // its lines are the box's own: a comment on a PR's page is an .item, whose space under it would spread them out
  assert.ok([...box.matchAll(/class="([^"]*)"/g)].every(([, c]) => !css.includes(`\n.${c} {`) || c === 'pullbox'), box);
  for (const act of ['pullBranch', 'closePull']) {
    assert.deepStrictEqual(R.clickMessage({ act, path: '/git/widgets' }), { type: act, path: '/git/widgets' });
    for (const bad of [undefined, '', 5]) assert.strictEqual(R.clickMessage({ act, path: bad }), null);
  }
}

// ---- the list
const list = R.listHtml({ kind: 'list', pulls: PULLS, total: 2, login: 'lee' }, NOW);
const lineOf = (h, n) => (h.match(new RegExp(`<div[^>]*data-act="pull" data-number="${n}"[^>]*>(.*?)</div>`)) || [])[1] || '';
const l45 = lineOf(list, 45), l48 = lineOf(list, 48);
assert.ok(/class="dot red"/.test(l45) && txt(l45).includes('changes requested'));
assert.ok(txt(l45).includes('#45'));
assert.ok(l45.includes('Cache the &lt;b&gt;token&lt;/b&gt; per account') && !l45.includes('<b>'));
// GitHub's shape (Sean, 2026-12-16: "the github's shape", with GitHub's PR list; "looks good" to the mockup): the
// state's dot, the title, then a grey line under it with the number, who opened it, when it last changed (by anyone,
// so not "lee updated"), and the state
assert.ok(l45.startsWith('<span class="dot red"></span><span class="title">Cache the &lt;b&gt;token&lt;/b&gt; per account</span>'), l45);
assert.ok(l45.endsWith('<span class="meta">#45 · you · updated 3 hours ago · changes requested</span>'), l45);
assert.ok(/class="dot running"/.test(l48) && txt(l48).endsWith('#48 · mina · updated 2 hours ago · checks 3/5'), l48);
assert.ok(/\.line \.meta\s*\{[^}]*--vscode-descriptionForeground/.test(fs.readFileSync(path.join(__dirname, '..', 'media', 'repo.css'), 'utf8')), 'grey');
assert.ok(list.indexOf('data-number="48"') < list.indexOf('data-number="45"'), 'in the order given');
assert.ok(txt(lineOf(R.listHtml({ kind: 'list', pulls: [{ ...PULLS[1], author: 'LEE' }], total: 1, login: 'lee' }, NOW), 45))
  .includes('#45 · you · '), 'logins are the same without case');
const one45 = (over) => txt(lineOf(R.listHtml({ kind: 'list', pulls: [{ ...PULLS[1], ...over }], total: 1, login: 'kim' }, NOW), 45));
assert.ok(one45({ updatedAt: 'not a time' }).endsWith('#45 · lee · changes requested'), 'no time: no "updated"');
assert.ok(one45({ state: { dot: 'gray' } }).endsWith('#45 · lee · updated 3 hours ago'), 'no words for the state: no " · " after');
const on40 = new Date(d40).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
assert.ok(one45({ updatedAt: d40 }).endsWith(`#45 · lee · updated on ${on40} · changes requested`), 'a date reads "on"');
// a failed check's name comes from GitHub: escaped
assert.ok(lineOf(R.listHtml({ kind: 'list', pulls: [{ ...PULLS[1], state: { text: 'CI failed: <b>lint</b>', dot: 'red' } }], total: 1, login: 'kim' }, NOW), 45)
  .endsWith('· CI failed: &lt;b&gt;lint&lt;/b&gt;</span>'), 'the state escaped');
assert.ok(R.listHtml({ kind: 'list', pulls: [], total: 0, login: 'lee' }, NOW).includes('No open PRs.'));
assert.ok(!list.includes('more open PR'));
const thirty = Array.from({ length: 30 }, (_, i) => ({ ...PULLS[0], number: 100 + i }));
assert.ok(/data-act="github" data-what="pulls"[^>]*>1 more open PR on GitHub ↗</
  .test(R.listHtml({ kind: 'list', pulls: thirty, total: 31, login: 'lee' }, NOW)));
assert.ok(/data-act="github" data-what="pulls"[^>]*>2 more open PRs on GitHub ↗</
  .test(R.listHtml({ kind: 'list', pulls: thirty, total: 32, login: 'lee' }, NOW)));
// a list kept from an earlier read (note 520, "The PR list", 2026-12-15): until the new one replaces it, a grey line
// over it says when it was read, in the machine's own zone, as the Email part says a time: the day too when not today's
const keptList = (at, pulls = PULLS) => R.listHtml({ kind: 'list', pulls, total: pulls.length, login: 'lee', branch: 'main', kept: { at } }, NOW);
const today = new Date(NOW);
const todayAt = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 12).toISOString();
const keptToday = keptList(todayAt);
assert.ok(keptToday.includes('<div class="asof">as of 09:12 · checking…</div>'), keptToday.slice(0, 120));
assert.ok(keptToday.indexOf('class="asof"') < keptToday.indexOf('class="list"'), 'over the list');
assert.ok(txt(keptToday).includes('Cache the <b>token</b> per account'), 'the list itself as ever');
assert.ok(txt(keptList(new Date(2026, 9, 31, 17, 5).toISOString())).includes('as of Oct 31, 17:05 · checking…'));
const keptNone = keptList(todayAt, []);
assert.ok(txt(keptNone).includes('as of 09:12 · checking…') && txt(keptNone).includes('No open PRs into main.'));
assert.ok(keptNone.indexOf('class="asof"') < keptNone.indexOf('class="empty"'));
const keptWhenever = txt(keptList('not a time'));
assert.ok(keptWhenever.includes('checking…') && !keptWhenever.includes('as of'), keptWhenever.slice(0, 80));
assert.ok(!list.includes('asof') && !list.includes('checking…'), 'a list just read has no line');

// ---- a PR's page
const p = pull();
const pt = txt(p);
assert.ok(/data-act="list"[^>]*>← PRs</.test(p));
assert.ok(!p.includes('Open its chat'), 'not in the top row any more');
// its tooltip (Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have tooltip")
assert.ok(p.endsWith(`<div class="footer"><span class="fill"></span><span class="chatnote"></span><a class="link" data-act="chat" role="button" tabindex="0" title="Open this PR's Claude chat"></a></div>`), 'the footer ends the page, with a place beside the link for what the host says of the chat');
// Sean, 2026-12-10: "the Ask links in the main tab, can we do pills?"
assert.ok(/\.link\.pill\s*\{[^}]*border-radius/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'media', 'repo.css'), 'utf8')), 'repo.css rounds it');
assert.strictEqual(R.footerHtml(false, 'chat'), '');
assert.ok(/data-act="github" data-what="pull"[^>]*>Open on GitHub ↗</.test(p));
assert.ok(!/data-act="chat"/.test(pull({ chat: false })) && !pull({ chat: false }).includes('class="footer"'), 'only when Perch found its chat');
assert.ok(pt.includes('Cache the token per account #45'));
assert.ok(/class="badge open"[^>]*>Open</.test(p));
assert.ok(/class="badge draft"[^>]*>Draft</.test(pull({ isDraft: true })));
assert.ok(/class="badge merged"[^>]*>Merged</.test(pull({ state: 'MERGED', mergedBy: 'lee' })));
assert.ok(/class="badge closed"[^>]*>Closed</.test(pull({ state: 'CLOSED' })));
assert.ok(pt.includes('you want to merge 2 commits into main from token-cache · 3 hours ago · +84 −12 in 5 files'));
assert.ok(txt(pull({ author: 'mina' })).includes('mina wants to merge 2 commits into main from token-cache · 3 hours ago'));
assert.ok(txt(pull({ state: 'MERGED', mergedBy: 'lee' }, 'mina')).includes('lee merged 2 commits into main from token-cache · 3 hours ago'));
assert.ok(txt(pull({ state: 'MERGED', mergedBy: 'lee' })).includes('you merged 2 commits'));
assert.ok(txt(pull({ commits: { headlines: ['A'], total: 1 }, changedFiles: 1 }))
  .includes('you want to merge 1 commit into main from token-cache · 3 hours ago · +84 −12 in 1 file'));
assert.ok(pt.includes('changes requested by mina · checks: 6 of 6 passed · review-bot approved'), 'the reviews line');
assert.ok(pt.includes('you opened this yesterday'));
assert.ok(p.includes('<p>Keeps one token per account.</p>'), 'PR text as given');
assert.ok(txt(pull({ bodyHtml: '' })).includes('No description.') && !pt.includes('No description.'));
assert.ok(pt.includes('○ 2 commits: Cache the token per account · Drop the cache on a 401'));
assert.ok(txt(pull({ commits: { headlines: ['A', 'B', 'C'], total: 4 } })).includes('○ 4 commits: A · B · C · and 1 more'));
assert.ok(pt.indexOf('you opened this') < pt.indexOf('○ 2 commits') && pt.indexOf('○ 2 commits') < pt.indexOf('review-bot commented'));
const order = ['review-bot commented yesterday', 'mina requested changes 3 hours ago', 'review-bot approved 2 hours ago',
  'mina reviewed an hour ago', 'you reviewed 5 minutes ago'].map((s) => pt.indexOf(s));
assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), `in the order made: ${order}`);
for (const html of ['<p>Auto-review: approved.</p>', '<p>The cache never forgets.</p>', '<p>Fine.</p>', '<p>One more thing.</p>',
  '<p>Old.</p>', '<p>Drop the entry here too.</p>']) assert.ok(p.includes(html), html);
const where = pt.indexOf('src/token.js line 42');
assert.ok(where > pt.indexOf('mina requested changes') && where < pt.indexOf('review-bot approved 2 hours ago'), 'a line comment under its review');
assert.ok(!pt.includes('earlier comment'));
const e22 = pull({ earlier: 22 });
assert.ok(/<div class="earlier">22 earlier comments on GitHub<\/div>/.test(e22), 'plain text, not a link');
assert.ok(txt(e22).indexOf('22 earlier comments on GitHub') < txt(e22).indexOf('review-bot commented'));
assert.ok(txt(pull({ earlier: 1 })).includes('1 earlier comment on GitHub'));
assert.ok(txt(pull({ author: 'LEE' })).includes('you want to merge'));
const bad = pull({ title: '<b>t</b>', base: 'a&b', head: '<i>h</i>', author: '<u>x</u>', commits: { headlines: ['<em>c</em>'], total: 1 },
  timeline: [{ kind: 'review', login: '<s>y</s>', at: at(H), state: 'APPROVED', bodyHtml: '', lines: [{ path: 'src/<x>.js', line: 1, bodyHtml: '' }] }],
  reviewers: [{ login: '<q>z</q>', state: 'APPROVED' }] });
for (const raw of ['<b>t</b>', '<i>h</i>', '<u>x</u>', '<s>y</s>', 'src/<x>.js', '<em>c</em>', '<q>z</q>']) assert.ok(!bad.includes(raw), raw);
for (const e of ['&lt;b&gt;t&lt;/b&gt;', 'into a&amp;b', '&lt;i&gt;h&lt;/i&gt;', '&lt;u&gt;x&lt;/u&gt;', '&lt;s&gt;y&lt;/s&gt;', 'src/&lt;x&gt;.js',
  '&lt;em&gt;c&lt;/em&gt;', '&lt;q&gt;z&lt;/q&gt;']) assert.ok(bad.includes(e), e);

// ---- the reviews line
const base = rl();
assert.strictEqual(txt(base), 'changes requested by mina · checks: 6 of 6 passed · review-bot approved');
assert.ok(/<button[^>]*data-act="act" data-which="action"[^>]*>changes requested<\/button> by mina/.test(base));
assert.ok(!/data-which="extra"/.test(base));
assert.ok(/<button[^>]*data-act="act" data-which="extra"[^>]*>3 unresolved comments<\/button>/
  .test(rl({ tracked: { ...TRACKED, extraText: '3 unresolved comments' } })));
const hostBusy = rl({ tracked: { ...TRACKED, extraText: '3 unresolved comments' } }, 'lee', 'merging…');
const rowBusy = rl({ tracked: { ...TRACKED, extraText: '3 unresolved comments', busy: true, busyText: 'updating…' } });
assert.ok(!/data-act="act"/.test(hostBusy) && !/data-act="act"/.test(rowBusy), 'no links while it runs');
assert.ok(txt(hostBusy).startsWith('merging…') && txt(rowBusy).startsWith('updating…'));
assert.ok(/<\/div><div class="error">GitHub said &lt;no&gt;\.<\/div>$/.test(rl({ tracked: { ...TRACKED, error: 'GitHub said <no>.' } })),
  'the panel\'s error, under the reviews line');
const untracked = rl({ tracked: null, line: { text: 'checks 3/5', dot: 'running' }, checks: { total: 5, passed: 3, failed: 0, running: 2 }, reviewers: [] });
assert.strictEqual(txt(untracked), 'checks 3/5');
assert.ok(!/<button/.test(untracked), 'plain words');
assert.strictEqual(txt(rl({ tracked: null, line: { text: 'conflicts', dot: 'red' } })),
  'conflicts · checks: 6 of 6 passed · changes requested by mina · review-bot approved');
assert.strictEqual(txt(rl({ tracked: null })), 'changes requested by mina · checks: 6 of 6 passed · review-bot approved');
const approving = (logins) => logins.map((login) => ({ login, state: 'APPROVED' }));
const none = { tracked: null, line: null, checks: { total: 0, passed: 0, failed: 0, running: 0 } };
assert.strictEqual(txt(rl({ ...none, reviewers: approving(['lee', 'mina']) }, null)), 'lee and mina approved');
assert.strictEqual(txt(rl({ ...none, reviewers: approving(['lee', 'mina', 'review-bot']) }, null)), 'lee, mina and review-bot approved');
assert.strictEqual(txt(rl({ ...none, reviewers: approving(['lee', 'mina']) })), 'you and mina approved');
const ck = (checks) => txt(rl({ tracked: null, line: null, reviewers: [], checks }));
assert.strictEqual(ck({ total: 6, passed: 4, failed: 2, running: 0 }), 'checks: 4 of 6 passed, 2 failed');
assert.strictEqual(ck({ total: 6, passed: 4, failed: 1, running: 1 }), 'checks: 4 of 6 passed, 1 failed, 1 running');
assert.strictEqual(ck({ total: 6, passed: 5, failed: 0, running: 1 }), 'checks: 5 of 6 passed, 1 running');
assert.strictEqual(ck({ total: 0, passed: 0, failed: 0, running: 0 }), '');
assert.ok(txt(rl({ tracked: null, line: null })).startsWith('checks: 6 of 6 passed'), 'a merged PR');

// ---- when it cannot be read
const KINDS = [
  { kind: 'noLogin', message: 'PRs are read with gh. Sign in with `gh auth login` as lee.' },
  { kind: 'sso', message: 'Resource protected by <SAML> enforcement.', url: 'https://github.com/orgs/acme/sso?authorization_request=a&b' },
  { kind: 'rate', message: 'GitHub\'s limit is used up; it resets at 9:00 AM.' },
  { kind: 'notRunning', message: 'The PRs part is not running.' },
  { kind: 'other', message: 'GitHub could not be reached (getaddrinfo ENOTFOUND).' },
];
for (const e of KINDS) {
  const h = R.errorHtml(e);
  assert.ok(/data-act="refresh"[^>]*>Try again</.test(h), e.kind);
  assert.ok(!/data-act="list"/.test(h), 'in the list\'s place, no top row');
}
assert.ok(R.errorHtml(KINDS[0]).includes('<code>gh auth login</code>'));
assert.ok(txt(R.errorHtml(KINDS[2])).includes('GitHub\'s limit is used up; it resets at 9:00 AM.'));
assert.ok(txt(R.errorHtml(KINDS[3])).includes('The PRs part is not running.'));
const sso = R.errorHtml(KINDS[1]);
assert.ok(sso.includes('&lt;SAML&gt;') && !sso.includes('<SAML>'));
assert.ok(/<a [^>]*href="https:\/\/github\.com\/orgs\/acme\/sso\?authorization_request=a&amp;b"[^>]*>Open on GitHub ↗<\/a>/.test(sso));
assert.ok(!R.errorHtml({ kind: 'sso', message: 'x', url: 'javascript:alert(1)' }).includes('<a '), 'https only');
assert.ok(!R.errorHtml(KINDS[4]).includes('Open on GitHub'));
const onPage = R.errorHtml(KINDS[4], 45);
assert.ok(/data-act="list"[^>]*>← PRs</.test(onPage) && /data-act="github" data-what="pull"[^>]*>Open on GitHub ↗</.test(onPage));
assert.ok(!/data-act="chat"/.test(onPage));
assert.ok(onPage.indexOf('← PRs') < onPage.indexOf('Try again'), 'the PR\'s top row first');

// ---- what a click means
assert.deepStrictEqual(R.clickMessage({ act: 'pull', number: '45' }), { type: 'pull', number: 45 });
for (const number of ['x', '0', '4.5', '-3', '', '99999999999', undefined]) assert.strictEqual(R.clickMessage({ act: 'pull', number }), null, String(number));
assert.strictEqual(R.clickMessage({}, 'https://github.com/mina'), null, 'a link is VS Code\'s to open, not the host\'s');
assert.deepStrictEqual(R.clickMessage({ act: 'act', which: 'action' }), { type: 'act', which: 'action' });
assert.deepStrictEqual(R.clickMessage({ act: 'act', which: 'extra' }), { type: 'act', which: 'extra' });
assert.strictEqual(R.clickMessage({ act: 'act', which: 'merge' }), null);
assert.deepStrictEqual(R.clickMessage({ act: 'github', what: 'pulls' }), { type: 'github', what: 'pulls' });
assert.deepStrictEqual(R.clickMessage({ act: 'github', what: 'repo' }), { type: 'github', what: 'repo' });
assert.strictEqual(R.clickMessage({ act: 'github', what: 'settings' }), null);
assert.deepStrictEqual(R.clickMessage({ act: 'copy', path: '/git/widgets-2' }), { type: 'copy', path: '/git/widgets-2' });
assert.strictEqual(R.clickMessage({ act: 'copy', path: '' }), null);
assert.strictEqual(R.clickMessage({ act: 'copy', index: '1' }), null);
for (const act of ['refresh', 'list', 'chat', 'commitChat']) assert.deepStrictEqual(R.clickMessage({ act }), { type: act });
// the header's pin and Add to Window name the copy they were drawn for, as a switch does; Check Out Another Copy names
// nothing
for (const act of ['addRecent', 'removeRecent', 'addToWindow']) {
  assert.deepStrictEqual(R.clickMessage({ act, path: '/git/widgets' }), { type: act, path: '/git/widgets' });
  for (const path of [undefined, '', 5]) assert.strictEqual(R.clickMessage({ act, path }), null, act + ' ' + path);
}
assert.deepStrictEqual(R.clickMessage({ act: 'checkout', path: '/git/widgets' }), { type: 'checkout' });
assert.strictEqual(R.clickMessage({ act: 'nope' }), null);
assert.strictEqual(R.clickMessage({}), null);
assert.strictEqual(R.clickMessage({}, ''), null);

// ---- the row of links under the header, and the branch the list is of (note 521, "The tab's branch", "The links")
const HEAD = { repo: 'acme/widgets', place: '/git/widgets · main', copies: ['/git/widgets'], copy: '/git/widgets' };
const links = { shown: 'prs', branch: 'develop', choices: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }, { name: 'fix/"q"&<x>', count: 0 }] };
const l = R.linksHtml(links);
assert.ok(/<span class="on">PRs<\/span>/.test(l));
// the branch on a line of its own under the row, not squeezed at its right (Sean, 2026-12-15: "show the into and the
// dropdown branch name as the next line"), and drawn as a dropdown there
assert.ok(/^<nav class="links">.*<\/nav><div class="branchline">into <select class="branch" data-act="branch">/.test(l), l);
assert.ok(/select\.branch\s*[,{][^}]*--vscode-dropdown-background/.test(fs.readFileSync(path.join(__dirname, '..', 'media', 'repo.css'), 'utf8')), 'styled');
assert.ok(l.includes('<option value="develop" selected>develop</option>'));
assert.ok(l.includes('<option value="main">main · 1 PR</option>'));
assert.ok(l.includes('<option value="fix/&quot;q&quot;&amp;&lt;x&gt;">fix/&quot;q&quot;&amp;&lt;x&gt;</option>'), 'escaped');
assert.ok(l.endsWith('<option value="">Another branch…</option></select></div>'));
assert.ok(R.linksHtml({ ...links, branch: 'main' }).includes('<option value="develop">develop · 12 PRs</option>'), 'the branch shown alone has no count');
assert.ok(!R.linksHtml({ shown: 'prs', branch: null, choices: [] }).includes('<select'), 'no branch: no chooser');
assert.ok(R.listHtml({ kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'develop' }, NOW).includes('No open PRs into develop.'));
assert.ok(R.listHtml({ kind: 'list', pulls: [], total: 0, login: 'lee', branch: '<b>' }, NOW).includes('No open PRs into &lt;b&gt;.'));
assert.ok(R.missingHtml({ kind: 'missing', branch: 'develop' }).includes("develop isn't on GitHub."));
assert.ok(!R.missingHtml({ kind: 'missing', branch: '<b>' }).includes('<b>'), 'escaped');
assert.deepStrictEqual(R.clickMessage({ act: 'branch', name: 'release/2026.1' }), { type: 'branch', name: 'release/2026.1' });
assert.deepStrictEqual(R.clickMessage({ act: 'branch', name: '' }), { type: 'otherBranch' });
assert.strictEqual(R.clickMessage({ act: 'branch' }), null);
const v = { header: HEAD, links, want: { kind: 'list' }, body: { kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'develop' } };
assert.ok(R.viewHtml(v, NOW).includes('<nav class="links">'));
assert.ok(!R.viewHtml({ ...v, links: null }, NOW).includes('<nav class="links">'));
assert.ok(R.viewHtml({ ...v, body: { kind: 'missing', branch: 'develop' } }, NOW).includes("develop isn't on GitHub."), 'in the list\'s place');

// ---- Commits (note 521, call 20)
{
  const c = R.linksHtml({ ...links, shown: 'commits' });
  assert.ok(c.includes('<span class="on">Commits</span>'), c);
  assert.ok(c.includes('data-act="list"') && !c.includes('data-act="commits"'), 'PRs a link, Commits the one shown');
  assert.ok(/<\/nav><div class="branchline">on <select class="branch"/.test(c) && !/into <select/.test(c), c);
  assert.ok(l.includes('data-act="commits"') && /into <select/.test(l), 'on PRs: Commits a link, and into');
  const sha = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
  const commits = [
    { sha, headline: 'Cache the <token>', login: 'lee', name: 'Lee', at: new Date(NOW - 7.2e6).toISOString(), url: 'https://github.com/acme/widgets/commit/' + sha },
    { sha: '9c8b7a6d5e4f', headline: 'Read once', login: 'mina', name: 'Mina', at: new Date(NOW - 1.08e7).toISOString(), url: 'x' },
  ];
  const h = R.commitsHtml({ kind: 'commits', commits, full: false, login: 'lee', branch: 'develop' }, NOW);
  assert.strictEqual((h.match(/class="line commit"/g) || []).length, 2);
  assert.ok(h.includes(`data-act="commit" data-sha="${sha}" role="button" tabindex="0"`), h);
  // as GitHub lists commits (Sean, 2026-12-16): the message's first line, then who and when, the hash at the right
  assert.ok(h.includes('<span class="title">Cache the &lt;token&gt;</span><span class="meta">you committed 2 hours ago</span><span class="sha">4e2f9a1</span>'), h);
  assert.ok(h.includes('<span class="meta">mina committed 3 hours ago</span>'), h);
  assert.ok(R.commitsHtml({ kind: 'commits', commits: [{ ...commits[1], at: 'x' }], full: false, login: 'lee', branch: 'develop' }, NOW)
    .includes('<span class="meta">mina</span>'), 'no time: no "committed"');
  assert.ok(R.commitsHtml({ kind: 'commits', commits: [{ ...commits[1], at: d40 }], full: false, login: 'lee', branch: 'develop' }, NOW)
    .includes(`<span class="meta">mina committed on ${new Date(d40).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>`), 'a date reads "on"');
  assert.ok(!h.includes('More commits on GitHub'));
  // an author with no GitHub login is named by the commit's own name, escaped; never ghost
  const anon = R.commitsHtml({ kind: 'commits', commits: [{ sha, headline: 'x', login: null, name: 'Lee', at: new Date(NOW).toISOString() }, { sha, headline: 'y', login: null, name: '<b>Al</b>', at: new Date(NOW).toISOString() }], full: false, login: 'lee', branch: 'develop' }, NOW);
  assert.ok(anon.includes('<span class="meta">Lee committed just now</span>') && anon.includes('&lt;b&gt;Al&lt;/b&gt; committed') && !anon.includes('ghost') && !anon.includes('<b>'), anon);
  const full = R.commitsHtml({ kind: 'commits', commits, full: true, login: 'lee', branch: 'develop' }, NOW);
  assert.ok(full.includes('data-act="github" data-what="commits"') && full.includes('More commits on GitHub ↗'));
  assert.ok(full.trimEnd().endsWith('More commits on GitHub ↗</div></div>'), 'the last line');
  assert.ok(R.commitsHtml({ kind: 'commits', commits: [], full: false, login: 'lee', branch: 'develop' }, NOW).includes('No commits on develop.'));
  assert.ok(R.viewHtml({ ...v, links: { ...links, shown: 'commits' }, want: { kind: 'commits' }, body: { kind: 'commits', commits, full: false, login: 'lee', branch: 'develop' } }, NOW).includes('line commit'));
  assert.strictEqual(R.clickMessage({ act: 'commit', sha: 'zz' }), null);
  assert.strictEqual(R.clickMessage({ act: 'commit', sha: '4E2F9A1' }), null);
  assert.strictEqual(R.clickMessage({ act: 'commit' }), null);
  assert.deepStrictEqual(R.clickMessage({ act: 'commit', sha }), { type: 'commit', sha });
  assert.deepStrictEqual(R.clickMessage({ act: 'commits' }), { type: 'commits' });
  assert.deepStrictEqual(R.clickMessage({ act: 'github', what: 'commits' }), { type: 'github', what: 'commits' });
  // a commit's page (note 521, call 21)
  {
    const SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b';
    const COMMIT_BODY = { kind: 'commit', login: 'mina', branch: 'develop', pr: { number: 47 }, commit: {
      sha: SHA, headline: 'Cache the token per account (#47)', rest: 'Each account keeps its own token.\nRead once.', login: 'lee', name: 'Lee',
      at: new Date(NOW - 7.2e6).toISOString(), url: 'u', additions: 84, deletions: 12,
      files: [{ path: 'src/token.js', additions: 60, deletions: 8 }, { path: 'src/a.js', additions: 20, deletions: 4 }, { path: 'test/<x>.js', additions: 4, deletions: 0 }], filesTotal: 3, filesMore: false } };
    const c = R.commitHtml(COMMIT_BODY, NOW);
    assert.ok(!c.includes('class="footer"'), 'no chat command: no footer');
    const withChat = R.commitHtml({ ...COMMIT_BODY, chat: true }, NOW);
    assert.ok(withChat.endsWith(`<div class="footer"><span class="fill"></span><span class="chatnote"></span><a class="link" data-act="commitChat" role="button" tabindex="0" title="Open this commit's Claude chat"></a></div>`));
    assert.ok(c.includes('data-act="commits">← Commits</button>'));
    assert.ok(c.includes('data-act="pull" data-number="47">#47</button>'));
    assert.ok(c.includes('data-act="github" data-what="commit">Open on GitHub ↗</button>'));
    assert.ok(/<h1 class="ptitle">Cache the token per account \(#47\) <span class="num">4e2f9a1<\/span><\/h1>/.test(c));
    assert.ok(c.includes('lee committed to develop 2 hours ago · +84 −12 in 3 files'), c);
    assert.ok(c.includes('<pre class="message">Each account keeps its own token.\nRead once.</pre>'));
    assert.ok(/src\/token\.js<\/span><span class="counts">\+60 −8</.test(c));
    assert.ok(c.includes('test/&lt;x&gt;.js') && !c.includes('<x>'), 'paths escaped');
    assert.ok(!R.commitHtml({ ...COMMIT_BODY, pr: null }, NOW).includes('data-number'), 'no PR read: no #47');
    const fifty = Array.from({ length: 50 }, (_, i) => ({ path: `f${i}.js`, additions: 1, deletions: 0 }));
    assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, files: fifty, filesTotal: 62 } }, NOW).includes('>and 12 more files on GitHub ↗</div>'), 'one page of files: how many more, exactly');
    assert.ok(!c.includes('more file'), 'all drawn: no more line');
    assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, filesTotal: 300, filesMore: true } }, NOW).includes('in 300+ files'));
    // more than one page of files on GitHub: the last line counts them as the size does, with a + (note 521, call 41)
    const pages = R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, files: fifty, filesTotal: 300, filesMore: true } }, NOW);
    assert.ok(pages.includes('in 300+ files') && pages.includes('>and 250+ more files on GitHub ↗</div>'), pages);
    assert.ok(R.errorHtml({ kind: 'other', message: 'x' }, undefined, SHA).includes('← Commits'));
    assert.ok(!R.errorHtml({ kind: 'other', message: 'x' }, undefined, undefined).includes('← Commits'));
    assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, rest: '<b>x</b>' } }, NOW).includes('&lt;b&gt;x&lt;/b&gt;'), 'escaped');
    assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, login: null, name: 'Lee' } }, NOW).includes('Lee committed to develop'));
    assert.ok(R.commitHtml({ ...COMMIT_BODY, login: 'lee' }, NOW).includes('you committed to develop'));
    assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, filesTotal: undefined } }, NOW).includes('in 3 files'), 'no total: the files drawn');
    const bare = R.commitHtml({ ...COMMIT_BODY, branch: undefined }, NOW);
    assert.ok(bare.includes('lee committed 2 hours ago') && !bare.includes('committed to'), 'no branch: no "to"');
    assert.deepStrictEqual(R.clickMessage({ act: 'github', what: 'commit' }), { type: 'github', what: 'commit' });
    const page = R.viewHtml({ header: HEAD, links: null, want: { kind: 'commit', sha: SHA }, body: COMMIT_BODY }, NOW);
    assert.ok(page.includes('class="ptitle"') && !page.includes('data-what="repo"'), 'a page: no repo link in the header');
    const err = R.viewHtml({ header: HEAD, links: null, want: { kind: 'commit', sha: SHA }, body: { kind: 'error', error: { kind: 'other', message: 'x' }, sha: SHA } }, NOW);
    assert.ok(err.includes('← Commits') && !err.includes('data-what="repo"'));
  }
}

// ---- how a PR's or a commit's line looks, at every width (note 520, calls 57 and 59; note 521, "Commits"): a title or
// a grey line too long for the tab wraps rather than being cut, so nothing runs off the right edge (Sean, 2026-12-16,
// after the titles had no room in a narrow tab). Nothing lays the page out here, so this reads the rules in repo.css
// that give the look: what the top-level rules naming a selector set, the later one winning.
{
  const css = fs.readFileSync(path.join(__dirname, '..', 'media', 'repo.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = []; // the top-level rules in order; an @-rule is passed over, braces and all
  for (let i = 0; ;) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    let depth = 1, j = open + 1;
    for (; depth && j < css.length; j++) depth += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0;
    const head = css.slice(i, open).trim(), body = css.slice(open + 1, j - 1);
    if (!head.startsWith('@')) rules.push({ sels: head.split(',').map((s) => s.trim()), body });
    i = j;
  }
  const decls = (body) => Object.fromEntries(body.split(';')
    .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]).filter(([k, v]) => k && v));
  const on = (sel) => Object.assign({}, ...rules.filter((r) => r.sels.includes(sel)).map((r) => decls(r.body)));
  // the text column may be narrower than its longest word, so a line is never wider than the tab; a bare 1fr column is
  // never narrower than the longest word in it
  for (const sel of ['.line', '.line.commit']) {
    const cols = on(sel)['grid-template-columns'] || '';
    assert.ok(/minmax\(0, 1fr\)/.test(cols) && !cols.replace(/minmax\(0, 1fr\)/g, '').includes('fr'),
      `${sel}: ${cols}`);
  }
  // the title and the grey line wrap, a long word too, and no rule keeps either to one line
  assert.strictEqual(on('.line .title')['overflow-wrap'], 'anywhere', 'the title wraps');
  assert.strictEqual(on('.line .meta')['overflow-wrap'], 'anywhere', 'the grey line wraps');
  const oneLine = rules.filter((r) => r.sels.some((s) => /^(\.line\b.*\s)?\.(title|meta)$/.test(s))
    && /white-space:\s*nowrap|text-overflow:\s*ellipsis/.test(r.body));
  assert.deepStrictEqual(oneLine.map((r) => r.sels.join(', ')), [], 'kept to one line');
  // the title in bold; the grey line under it, not under a PR's dot; a commit's title across the line, and its grey
  // line under it with the hash at the right; a thin line between two lines
  assert.ok(['600', '700', 'bold'].includes(on('.line .title')['font-weight']), 'the title in bold');
  assert.strictEqual(on('.line .meta')['grid-column'], '2', 'the grey line under the title');
  assert.strictEqual(on('.line.commit .title')['grid-column'], '1 / -1', 'a commit\'s title across the line');
  assert.strictEqual(on('.line.commit .meta')['grid-column'], '1', 'its grey line under it, the hash at its right');
  assert.ok(/^1px solid /.test(on('.line + .line')['border-top'] || ''), 'a thin line between two lines');
}

// ---- Permissions (note 710): the third page, a copy's switches
const HEAD2 = { repo: 'acme/widgets', place: '/git/widgets-2 · main', copies: ['/git/widgets', '/git/widgets-2'], copy: '/git/widgets-2' };
const swRow = (id, value, from, place) => ({ id, label: id, value, from, place });
const SV = { path: '/git/widgets', title: 'Acme Works', all: null, workspace: '/git',
  rows: [swRow('read', true, 'workspace', '/git'), swRow('push', true, 'copy', '/git/widgets')] };
{
  const lk = (x) => txt(R.linksHtml(x)).replace(/\s+/g, ' ');
  assert.ok(/^PRs\s*·\s*Commits\s*·\s*Permissions/.test(lk({ shown: 'prs', branch: 'main', choices: [{ name: 'main', count: 2 }], permissions: true })));
  assert.ok(/<button[^>]*data-act="permissions"[^>]*>Permissions<\/button>/.test(R.linksHtml({ shown: 'prs', branch: 'main', choices: [], permissions: true })));
  const onP = R.linksHtml({ shown: 'permissions', permissions: true });
  assert.ok(onP.includes('<span class="on">Permissions</span>') && onP.includes('data-act="list"') && !onP.includes('<select'));
  assert.ok(!R.linksHtml({ shown: 'prs', branch: 'main', choices: [] }).includes('Permissions'));
  for (const act of ['permissions', 'central']) assert.deepStrictEqual(R.clickMessage({ act }), { type: act });
  assert.deepStrictEqual(R.clickMessage({ act: 'retry' }), { type: 'refresh' });
  const PB = { kind: 'permissions', of: 'copy', path: '/git/widgets', label: '/git/widgets', home: false, view: SV };
  assert.deepStrictEqual(R.switchMessage(PB, { row: 'push' }), { type: 'set', row: 'push', value: false, path: '/git/widgets' });
  assert.deepStrictEqual(R.switchMessage(PB, { back: 'push' }), { type: 'back', row: 'push', path: '/git/widgets' });
  assert.strictEqual(R.switchMessage({ ...PB, view: null }, { row: 'push' }), null);
  assert.strictEqual(R.switchMessage(PB, { row: "nosuchrow" }), null, "a row the view does not have");
  assert.strictEqual(R.switchMessage({ kind: 'list' }, { row: 'push' }), null);
  assert.strictEqual(R.switchMessage(PB, { act: 'list' }), null);
  const pv = R.viewHtml({ header: HEAD2, links: { shown: 'permissions', permissions: true }, want: { kind: 'permissions' }, body: PB }, NOW);
  assert.ok(pv.includes('<div class="switches">') && !pv.includes('<h1') && txt(pv).includes("What Agentic Works' Claude tabs may do in this copy without asking first."));
  assert.ok(pv.includes('<select'), 'the copy chooser stays on Permissions');
  assert.ok(txt(R.viewHtml({ header: HEAD2, links: null, want: { kind: 'permissions' }, body: { ...PB, view: null } }, NOW)).includes('The Agents part did not answer, so the switches cannot be shown.'));
  // ---- Search: the fourth link, and a copy's search view
  assert.ok(/Permissions<\/[a-z]+><span class="sep">·<\/span>.*Search/.test(R.linksHtml({ shown: 'list', permissions: true, search: true })));
  assert.ok(/data-act="search"[^>]*>Search</.test(R.linksHtml({ shown: 'prs', branch: 'main', choices: [], permissions: true, search: true })));
  assert.ok(R.linksHtml({ shown: 'search', permissions: true, search: true }).includes('<span class="on">Search</span>'));
  assert.ok(!R.linksHtml({ shown: 'search', permissions: true, search: true }).includes('<select'), 'on Search no branch');
  assert.ok(!R.linksHtml({ shown: 'prs', branch: 'main', choices: [] }).includes('Search'));
  assert.deepStrictEqual(R.clickMessage({ act: 'search' }), { type: 'search' });
  const SEV = { path: '/git/a', value: true, from: 'workspace', place: '~/git', back: null, machine: true, index: { text: 'Index: 12,430 files · keywords ready' }, ignore: { exists: false, patterns: [] } };
  const SB = { kind: 'search', path: '/git/a', label: '~/git/a', view: SEV };
  const sh = (b) => R.viewHtml({ header: HEAD2, links: { shown: 'search', permissions: true, search: true }, want: { kind: 'search' }, body: b }, NOW);
  const html = sh(SB);
  assert.ok(html.includes('from ~/git') && html.includes('Index: 12,430 files · keywords ready') && html.includes('>Create<'));
  assert.ok(html.includes('Search this copy') && html.includes('role="switch"') && html.includes('data-act="searchSet"') && html.includes('data-act="build"') && html.includes('>Build again<'));
  assert.strictEqual((html.match(/<span class="knob"><\/span><\/button>/g) || []).length, (html.match(/role="switch"/g) || []).length, 'each switch with its knob (note 101, One switch for every tab)');
  // and drawn as it says: a switch has no word, so its class (on or off) is all that shows what its aria-checked tells
  // a screen reader
  const SET = /class="sw ([a-z]+)" role="switch" data-act="searchSet" aria-checked="([a-z]+)"/;
  const drawn = (h) => SET.exec(h).slice(1);
  assert.deepStrictEqual([drawn(html), drawn(sh({ ...SB, view: { ...SEV, value: false } }))],
    [['on', 'true'], ['off', 'false']], 'Search this copy, drawn on or off as it says');
  assert.ok(txt(html).includes('Left out by .codebaseignore: none'));
  assert.ok(!html.includes('Codebase search is off on this machine'));
  const own = txt(sh({ ...SB, view: { ...SEV, from: 'copy', back: '~/git', ignore: { exists: true, patterns: ['a', 'b'] } } }));
  assert.ok(own.includes('this copy') && own.includes('Back to ~/git') && own.includes('2 patterns') && own.includes('Open'), own);
  const ownNone = sh({ ...SB, view: { ...SEV, from: 'copy', back: null } });
  assert.ok(/data-act="searchBack"[^>]*>Back</.test(ownNone));
  assert.ok(txt(sh({ ...SB, view: { ...SEV, ignore: { exists: true, patterns: ['*'] } } })).includes('everything (*)'));
  assert.ok(txt(sh({ ...SB, view: { ...SEV, ignore: { exists: true, patterns: ['x'] } } })).includes('1 pattern '));
  assert.ok(sh({ ...SB, view: { ...SEV, machine: false } }).includes('<p class="dim">Codebase search is off on this machine: these settings are kept until it is on.</p>'));
  assert.ok(txt(sh({ ...SB, view: null })).includes('The Agents part did not answer'));
  // the index as the footer's panel has it: files, sections, with vectors, search, state (Sean, 2026-12-11)
  const ROW = { files: 2233, sections: 41870, vectors: 41000, search: 'meaning', state: 'up to date' };
  const table = sh({ ...SB, view: { ...SEV, index: { text: 'Index: 2,233 files · keywords ready · meaning 98%', row: ROW } } });
  const cells = (h, tag) => [...h.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'g'))].map((m) => m[1]);
  assert.deepStrictEqual(cells(table, 'th'), ['files', 'sections', 'with vectors', 'search', 'state']);
  assert.deepStrictEqual(cells(table, 'td'), ['2,233', '41,870', '41,000', 'meaning', 'up to date']);
  assert.ok(!table.includes('Index: 2,233') && table.includes('>Build again<'), 'the table in place of the line, Build again kept');
  assert.deepStrictEqual(cells(sh({ ...SB, view: { ...SEV, index: { text: '', row: { ...ROW, vectors: null, search: 'keywords' } } } }), 'td').slice(2, 4), ['—', 'keywords'], 'no search by meaning: no vector count');
  assert.ok(/\.search table[^{]*\{/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'media', 'switches.css'), 'utf8')), 'styled');
  assert.deepStrictEqual(R.switchMessage(SB, { act: 'searchSet' }), { type: 'searchSet', path: '/git/a', value: false });
  assert.deepStrictEqual(R.switchMessage({ ...SB, view: { ...SEV, value: false } }, { act: 'searchSet' }), { type: 'searchSet', path: '/git/a', value: true });
  assert.deepStrictEqual(R.switchMessage(SB, { act: 'searchBack' }), { type: 'searchBack', path: '/git/a' });
  assert.deepStrictEqual(R.switchMessage(SB, { act: 'build' }), { type: 'build', path: '/git/a' });
  assert.deepStrictEqual(R.switchMessage(SB, { act: 'ignore' }), { type: 'ignore', path: '/git/a' });
  assert.strictEqual(R.switchMessage({ ...SB, view: null }, { act: 'build' }), null);
}

// ---- in the webview: draws on `draw`, keeps with setState what the host says it needs to come back on that view, and
// posts what a click means
{
  const posted = [], saved = [], rootOn = {}, winOn = {}, docOn = {};
  const on = (o) => (type, fn) => { (o[type] = o[type] || []).push(fn); };
  const clone = (m) => JSON.parse(JSON.stringify(m));   // as a webview's messages are, and so in this realm
  const focused = [];
  const found = [];
  // querySelectorAll finds, in what is drawn, as many elements as the page's selectors match there (class names only)
  const classOf = { '.ptitle': /class="ptitle"/g, '.md': /class="md"/g, 'pre.message': /<pre class="message"/g };
  const chatnote = { textContent: '' };   // the place beside the chat's button, found while what is drawn has one
  let button = null;   // the chat's button of what is drawn, made anew with it
  // the folds of what is drawn, made anew with it and shut, as a browser makes them, and so the chat's button and the
  // place beside it, empty
  let html = '', folds = [];
  const foldsIn = (h) => [...h.matchAll(/<details>(?:<summary>([^<]*)<\/summary>)?/g)].map(([, words]) => ({ open: false, querySelector: (q) => (q === 'summary' && words ? { textContent: words } : null) }));
  const root = { get innerHTML() { return html; }, set innerHTML(h) { html = h; folds = foldsIn(h); chatnote.textContent = ''; button = h.includes('<div class="footer">') ? {} : null; }, addEventListener: on(rootOn), contains: () => true,
    querySelector: (q) => {
      if (q === '.chatnote') return root.innerHTML.includes('<span class="chatnote">') ? chatnote : null;
      if (q === '.footer .link') return button;
      found.push(q); return { focus: () => focused.push(q) };
    },
    querySelectorAll: (q) => (q === 'details' ? folds : q.split(',').map((x) => x.trim()).flatMap((sel) => (root.innerHTML.match(classOf[sel] || /$^/g) || []).map((_, i) => ({ sel, i })))) };
  // the links code is the Jira part's, tested in a real DOM (src/jiraLinks.js): here, what the page asks of it
  const linked = [];
  let taken = null;
  const jiraLinks = { linkTicketKeys: (r, projects, d, onTicket) => linked.push({ r, projects, d, onTicket }), takeJiraClicks: (d, getRules, send) => { taken = { d, getRules, send }; } };
  // and what draws the button of the page's chat is tested so too (the root's test/chatIcon.test.js)
  const icons = [];
  const chatIcon = { draw: (link, icon) => icons.push([link === button, icon]) };
  const doc = { createElement: () => root, body: { append: () => {} }, activeElement: null, addEventListener: (type, fn, first) => { if (first === true) on(docOn)(type, fn); } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'media', 'repo.js'), 'utf8'), {
    acquireVsCodeApi: () => ({ postMessage: (m) => posted.push(clone(m)), setState: (s) => saved.push(s), getState: () => undefined }),
    document: doc, CSS: { escape: (x) => x },
    window: { addEventListener: on(winOn), gannetSwitches: require('../media/switches.js'), GannetDeleteBox: require('../media/deletebox.js'), jiraLinks, chatIcon },
  });
  assert.deepStrictEqual(posted, [{ type: 'ready' }]);
  const header = { repo: 'acme/widgets', place: '/git/widgets · main', copies: ['/git/widgets'], copy: '/git/widgets' };
  const LIST = { kind: 'list' }, PR45 = { kind: 'pull', number: 45 };
  const draw = (body, want = LIST) => winOn.message.forEach((f) => f({ data: { type: 'draw', view: { header, links: want === LIST ? links : null, want, body },
    saved: { repo: 'acme/widgets', ...(want.number ? { number: want.number } : {}) } } }));
  draw({ kind: 'reading' });
  assert.ok(root.innerHTML.includes('acme/widgets') && root.innerHTML.includes('reading…'));
  assert.deepStrictEqual(saved.pop(), { repo: 'acme/widgets' });
  draw({ kind: 'reading' }, PR45);
  assert.deepStrictEqual(saved.pop(), { repo: 'acme/widgets', number: 45 });
  draw({ kind: 'pull', page: PAGE, login: 'lee', busy: null }, PR45);
  assert.ok(root.innerHTML.includes('Cache the token per account') && !root.innerHTML.includes('data-what="repo"'));
  assert.ok(!root.innerHTML.includes('<nav class="links">'), 'a page has its back link instead');
  assert.deepStrictEqual(saved.pop(), { repo: 'acme/widgets', number: 45 });
  draw({ kind: 'list', pulls: PULLS, total: 2, login: 'lee', branch: 'develop' });
  assert.ok(root.innerHTML.includes('data-number="48"') && root.innerHTML.includes('data-what="repo"'));
  assert.ok(root.innerHTML.includes('<option value="develop" selected>develop</option>'), 'the row of links, on its branch');
  assert.deepStrictEqual(saved.pop(), { repo: 'acme/widgets' });
  draw({ kind: 'error', error: { kind: 'other', message: 'It failed.' }, number: 45 }, PR45);
  assert.ok(root.innerHTML.includes('It failed.') && root.innerHTML.includes('← PRs'));
  assert.deepStrictEqual(saved.pop(), { repo: 'acme/widgets', number: 45 });
  winOn.message.forEach((f) => f({ data: { type: 'other' } }));
  assert.strictEqual(saved.length, 0, 'only draw draws');
  // what the host says of the chat goes beside its button, as text, and '' takes it back; the page is not drawn again for
  // it, which would fold what he unfolded in it, drop his selection and take the focus off the button
  const say = (m) => winOn.message.forEach((f) => f({ data: { type: 'chatNote', ...m } }));
  say({ text: 'on a page with no chat to open' });
  icons.length = 0;
  draw({ kind: 'pull', page: PAGE, login: 'lee', busy: null }, PR45);
  assert.deepStrictEqual(icons.splice(0), [[true, null]], 'drawn with its words, until the host says an icon');
  saved.length = 0;
  const drawn = root.innerHTML;
  assert.strictEqual(chatnote.textContent, '', 'no place for it there');
  say({ text: 'Its chat is "a <b>", already in front.' });
  assert.strictEqual(chatnote.textContent, 'Its chat is "a <b>", already in front.');
  for (const text of [undefined, null, 5]) say({ text });
  assert.strictEqual(chatnote.textContent, 'Its chat is "a <b>", already in front.', 'only words are said');
  say({ text: '' });
  assert.deepStrictEqual([chatnote.textContent, root.innerHTML === drawn, saved], ['', true, []]);
  // nor for the icon a new chat would open with (note 224), which the host says as it changes: put on the button there is,
  // then on that of each page drawn; null is its words again. A page with no button is left alone, and the next has it
  const there = button, showIcon = (icon) => winOn.message.forEach((f) => f({ data: { type: 'chatIcon', icon } }));
  showIcon(SPLASH);
  assert.deepStrictEqual([icons.splice(0), button === there, root.innerHTML === drawn, saved], [[[true, SPLASH]], true, true, []]);
  draw({ kind: 'reading' }, PR45);
  showIcon(CUBE);
  assert.deepStrictEqual([button, icons.splice(0)], [null, []]);
  draw({ kind: 'pull', page: PAGE, login: 'lee', busy: null }, PR45);
  assert.deepStrictEqual(icons.splice(0), [[true, CUBE]]);
  showIcon(null);
  assert.deepStrictEqual(icons.splice(0), [[true, null]]);
  saved.length = 0;
  // drawn again, as the PR is read again, the page keeps unfolded what he unfolded in it: each fold is known by its words,
  // if it has any, and, of those with the same, by which it is. Another PR's page, which comes after reading…, starts
  // with all shut
  const drawFolds = (words, want = PR45) => draw({ kind: 'pull', page: pg({ bodyHtml: words.map((w) => `<details>${w && `<summary>${w}</summary>`}<p>x</p></details>`).join('') }), login: 'lee', busy: null }, want);
  drawFolds(['Release notes', 'Commits', 'Commits', 'Commits', '']);
  folds[0].open = folds[2].open = folds[4].open = true;
  for (const first of ['Changelog', 'News']) drawFolds([first, 'Release notes', 'Commits', 'Commits', 'Commits', '']);
  assert.deepStrictEqual(folds.map((f) => f.open), [false, true, false, true, false, true]);
  const PR48 = { kind: 'pull', number: 48 };
  draw({ kind: 'reading' }, PR48);
  drawFolds(['Release notes'], PR48);
  assert.deepStrictEqual(folds.map((f) => f.open), [false]);
  // read again with nothing changed, the page is not made anew, which would close an open chooser and drop his selection
  // and the focus; what stood beside the button goes all the same, as the host takes it to
  const made = folds;
  say({ text: 'Its chat is open in the gears window.' });
  drawFolds(['Release notes'], PR48);
  assert.deepStrictEqual([folds === made, chatnote.textContent], [true, '']);
  drawFolds(['Changelog'], PR48);
  assert.notStrictEqual(folds, made, 'and is once something has');
  // two PRs being read look alike; the one read last comes back after a reload
  for (const want of [PR45, PR48]) draw({ kind: 'reading' }, want);
  assert.deepStrictEqual(saved.pop(), { repo: 'acme/widgets', number: 48 });
  saved.length = 0;
  // Permissions: a switch click posts the set for the copy drawn; a draw keeps the focus
  const PW = { kind: 'permissions' };
  const PB = { kind: 'permissions', of: 'copy', path: '/git/widgets', label: '/git/widgets', home: false, view: SV };
  const header2 = { ...header, copies: ['/git/widgets', '/git/widgets-2'], copy: '/git/widgets-2' };
  const drawP = (view = SV) => winOn.message.forEach((f) => f({ data: { type: 'draw', view: { header: header2, links: { shown: 'permissions', permissions: true }, want: PW, body: { ...PB, view } } } }));
  drawP();
  assert.ok(root.innerHTML.includes('data-row="push"'));
  assert.deepStrictEqual(focused, [], 'nothing had the focus');
  doc.activeElement = { dataset: { row: 'push' } };
  drawP({ ...SV, rows: [swRow('push', false, 'copy', '/git/widgets')] });
  assert.deepStrictEqual(focused, ['[data-row="push"]'], 'the switch that had the focus, clicked, has it again');
  doc.activeElement = null;

  // Jira links (note 411): clicks on the site's links are asked for once, with the rules as they are; a key's click posts
  // its key; with the projects known, a drawn page has its keys linked in its title, description, comments and a commit's
  // message, the message's own pre as the root
  assert.ok(taken && taken.d === doc, 'the clicks are taken once, on the document');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(taken.getRules())), { site: null, pages: false, projects: [] });
  posted.length = 0;
  const RULES = { site: 'https://example.atlassian.net', pages: true, projects: ['PLAT'] };
  winOn.message.forEach((f) => f({ data: { type: 'linkRules', rules: RULES } }));
  assert.deepStrictEqual(taken.getRules(), RULES);
  linked.length = 0;
  const PRJ = { ...PAGE, bodyHtml: '<p>Fixes PLAT-1.</p>', timeline: [{ kind: 'comment', login: 'mina', at: at(H), state: null, bodyHtml: '<p>See PLAT-2.</p>', lines: [] }] };
  draw({ kind: 'pull', page: PRJ, login: 'lee', busy: null }, PR45);
  assert.deepStrictEqual(linked.map((l) => l.r), [{ sel: '.ptitle', i: 0 }, { sel: '.md', i: 0 }, { sel: '.md', i: 1 }]);
  assert.ok(linked.every((l) => l.d === doc && JSON.stringify(l.projects) === '["PLAT"]'));
  linked.length = 0;
  draw({ kind: 'commit', commit: { sha: 'abc1234def', headline: 'Fix PLAT-3', rest: 'More on PLAT-4.', files: [], at: at(H) }, login: 'lee' }, { kind: 'commit', sha: 'abc1234def' });
  assert.deepStrictEqual(linked.map((l) => l.r), [{ sel: '.ptitle', i: 0 }, { sel: 'pre.message', i: 0 }]);
  // a key's click is the host's, by its key
  linked[0].onTicket('PLAT-3');
  assert.deepStrictEqual(posted.splice(0).slice(-1), [{ type: 'openTicket', key: 'PLAT-3' }]);
  // new rules link again what is drawn, at once, so that the keys are there with no further draw
  linked.length = 0;
  winOn.message.forEach((f) => f({ data: { type: 'linkRules', rules: { site: RULES.site, pages: true, projects: ['OPS', 'PLAT'] } } }));
  assert.deepStrictEqual(linked.map((l) => l.r), [{ sel: '.ptitle', i: 0 }, { sel: 'pre.message', i: 0 }]);
  assert.deepStrictEqual(linked[0].projects, ['OPS', 'PLAT']);
  // a bad rules message is ignored
  linked.length = 0;
  winOn.message.forEach((f) => f({ data: { type: 'linkRules', rules: 'x' } }));
  assert.deepStrictEqual(linked, []);
  // what the click-taker sends reaches the host
  taken.send({ type: 'openTicket', key: 'PLAT-1', url: 'https://example.atlassian.net/browse/PLAT-1' });
  taken.send({ type: 'openPage', url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/42/Plan' });
  assert.deepStrictEqual(posted.splice(0), [
    { type: 'openTicket', key: 'PLAT-1', url: 'https://example.atlassian.net/browse/PLAT-1' },
    { type: 'openPage', url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/42/Plan' },
  ]);
  drawP();   // the view the clicks below are on
  const el = (tagName, dataset, href) => ({ tagName, dataset, getAttribute: (n) => (n === 'href' ? href : null) });
  // what the page did with the click: prevented its default, or stopped it before the window, where VS Code's handler is
  const click = (t) => {
    const did = [];
    rootOn.click.forEach((f) => f({ target: { closest: () => t }, preventDefault: () => did.push('prevented'), stopPropagation: () => did.push('stopped') }));
    return did;
  };
  assert.deepStrictEqual(click(el('DIV', { act: 'pull', number: '48' })), []);
  // 2026-12-05, after the same in a Teams tab: VS Code opens any link clicked in a webview, on the window, whether or not
  // the page prevents the default, and in a trusted workspace without asking; the host opened it too, with
  // openExternal, which asks first for a domain VS Code doesn't trust
  assert.deepStrictEqual(click(el('A', {}, 'https://github.com/mina')), [], 'a link (PR text, Open on GitHub ↗) is left to VS Code');
  assert.deepStrictEqual(click(el('A', { act: 'chat' })), [], 'an Ask is a link with no href, the host\'s');
  assert.deepStrictEqual(click(el('BUTTON', { act: 'act', which: 'action' })), []);
  click(null);
  click(el('DIV', { act: 'pull', number: 'x' }));
  assert.deepStrictEqual(posted, [{ type: 'pull', number: 48 }, { type: 'chat' }, { type: 'act', which: 'action' }]);
  posted.length = 0;
  click(el('BUTTON', { row: 'push' }));
  click(el('A', { act: 'central' }, '#'));
  click(el('BUTTON', { act: 'retry' }));
  assert.deepStrictEqual(posted, [{ type: 'set', row: 'push', value: false, path: '/git/widgets' }, { type: 'central' }, { type: 'refresh' }]);
  posted.length = 0;
  // the ↓ and its box's ×, on Permissions as on any other view
  click(el('BUTTON', { act: 'pullBranch', path: '/git/widgets-2' }));
  click(el('BUTTON', { act: 'closePull', path: '/git/widgets-2' }));
  assert.deepStrictEqual(posted, [{ type: 'pullBranch', path: '/git/widgets-2' }, { type: 'closePull', path: '/git/widgets-2' }]);
  posted.length = 0;
  const change = (s) => rootOn.change.forEach((f) => f({ target: { closest: () => s } }));
  change({ value: '/git/widgets-2', dataset: { act: 'copy' } });
  assert.deepStrictEqual(posted, [{ type: 'copy', path: '/git/widgets-2' }]);
  // the branch chooser: a branch it offers, which it shows from then on, or Another branch…, after which it shows the
  // tab's branch again until the host draws
  draw({ kind: 'list', pulls: [{ ...PULLS[0], updatedAt: new Date(Date.now() - 2 * H).toISOString() }], total: 1, login: 'lee', branch: 'develop' });
  assert.ok(root.innerHTML.includes('updated 2 hours ago'), 'the times are by the clock');
  posted.length = 0;
  root.innerHTML = '';
  change({ value: 'main', dataset: { act: 'branch' } });
  assert.deepStrictEqual([posted, root.innerHTML], [[{ type: 'branch', name: 'main' }], '']);
  change({ value: '', dataset: { act: 'branch' } });
  assert.deepStrictEqual(posted, [{ type: 'branch', name: 'main' }, { type: 'otherBranch' }]);
  assert.ok(root.innerHTML.includes('<option value="develop" selected>develop</option>'), 'drawn again, on the tab\'s branch');

  // Add to Window (note 510): with nothing to ask first, its click is the host's at once; else it opens the box under it,
  // with the keyboard in it, and the host is told by the box's button alone
  {
    const W1 = '/git/widgets', W2 = '/git/widgets-2', ADD = { title: 'Add /git/widgets to this window?', lines: ['One.'] };
    const shown = () => root.innerHTML.split('class="delbox"').length - 1;
    const drawA = (o = {}, want = LIST) => {
      winOn.message.forEach((f) => f({ data: { type: 'draw', view: { header: { ...header2, copy: W1, add: ADD, ...o }, links: null, want, body: { kind: 'reading' } } } }));
      return shown();
    };
    // a press of the mouse and its click, `detail` the how many-th in a row; what the document asked to hear first (docOn)
    // it does, and may keep it
    const press = (t, detail = 1) => {
      const is = t.dataset.del ? '[data-del]' : '[data-act]';
      for (const type of ['mousedown', 'click']) {
        let stopped = false;
        const e = { detail, target: { closest: (q) => (q.split(', ').includes(is) ? t : null) }, preventDefault() {}, stopPropagation() { stopped = true; } };
        (docOn[type] || []).forEach((f) => f(e));
        if (!stopped) (rootOn[type] || []).forEach((f) => f(e));
      }
    };
    const key = (k) => { const did = []; rootOn.keydown.forEach((f) => f({ key: k, target: { matches: () => false }, preventDefault: () => did.push('prevented') })); return did; };
    // what it came to: what the host was told, where the keyboard was put, whether the box is there
    const after = (does) => { posted.length = focused.length = 0; does(); return [posted.splice(0), focused.splice(0), shown()]; };
    const add = el('BUTTON', { act: 'addToWindow', path: W1 }), yes = el('BUTTON', { del: 'go' }), no = el('BUTTON', { del: 'cancel' }), line = el('DIV', { act: 'pull', number: '48' });
    const told = { type: 'addToWindow', path: W1 }, IN = ['.asks .delbox'], BACK = ['[data-act="addToWindow"]'];
    drawA({ add: { ...ADD, lines: [] } });
    assert.deepStrictEqual(after(() => press(add)), [[told], [], 0]);
    drawA();
    // the copy's other buttons do what they do, and ask nothing
    assert.deepStrictEqual(after(() => press(el('BUTTON', { act: 'addRecent', path: W1 }))), [[{ type: 'addRecent', path: W1 }], [], 0]);
    assert.deepStrictEqual(after(() => press(add)), [[], IN, 1]);
    assert.deepStrictEqual(after(() => press(add, 2)), [[], IN, 1], 'a double click');
    // drawn again while it is open, it is there still, the keyboard where it was, in it or elsewhere
    const inBox = (del) => ({ dataset: del ? { del } : {}, closest: (q) => (q === '.delbox' ? {} : null) }), elsewhere = { dataset: { act: 'refresh' }, closest: () => null };
    for (const [i, [on, to]] of [[inBox('cancel'), ['.asks [data-del="cancel"]']], [inBox(), IN], [elsewhere, []], [null, []]].entries()) {
      doc.activeElement = on;
      assert.deepStrictEqual(after(() => drawA({ place: `${W1} · ${i}` })), [[], to, 1]);
    }
    // a key but Escape is the browser's: Tab goes to its buttons
    for (const k of ['Tab', 'Enter']) assert.deepStrictEqual(after(() => assert.deepStrictEqual(key(k), [])), [[], [], 1], k);
    assert.deepStrictEqual(after(() => press(yes)), [[told], BACK, 0]);
    // the box gone, a double click's second click is not for what has come up under the mouse; those after that are, a
    // double click too
    const pulled = [[{ type: 'pull', number: 48 }], [], 0];
    assert.deepStrictEqual([2, 1, 2].map((detail) => after(() => press(line, detail))), [[[], [], 0], pulled, pulled]);
    for (const close of [() => press(no), () => assert.deepStrictEqual(key('Escape'), ['prevented'])]) {
      press(add);
      assert.strictEqual(shown(), 1);
      assert.deepStrictEqual(after(close), [[], BACK, 0]);
    }
    assert.deepStrictEqual(after(() => assert.deepStrictEqual(key('Escape'), [])), [[], [], 0], 'with none open, Escape is the browser\'s');
    // it goes with what it was asked on, and isn't there again by itself: another copy, a window that has the copy now or
    // that nothing is asked for any more, another page
    for (const [o, want] of [[{ copy: W2 }], [{ add: undefined }], [{ add: { ...ADD, lines: [] } }], [{}, PR45]]) {
      drawA();
      press(add);
      assert.deepStrictEqual([shown(), drawA(o, want), drawA()], [1, 0, 0]);
    }
  }
}

console.log('REPO PAGE OK');
