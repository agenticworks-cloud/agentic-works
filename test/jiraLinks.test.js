'use strict';
// The one file of link rules (src/jiraLinks.js), in Node and in a DOM (jsdom from parts/agents), and its copies.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { JSDOM } = require(require.resolve('jsdom', { paths: [path.join(root, 'parts', 'agents')] }));
const L = require('../src/jiraLinks');
const R = { site: 'https://example.atlassian.net', pages: true };

(async () => {
  // classify: the ticket shapes, a page, case
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/browse/PLAT-123456', R), { kind: 'ticket', key: 'PLAT-123456' });
  assert.deepStrictEqual(L.classify('https://EXAMPLE.atlassian.net/browse/plat-7?focusedCommentId=9', R), { kind: 'ticket', key: 'PLAT-7' });
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/jira/software/c/projects/PLAT/issues/PLAT-2', R), { kind: 'ticket', key: 'PLAT-2' });
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/jira/servicedesk/projects/HELP/queues/custom/1/HELP-12', R), { kind: 'ticket', key: 'HELP-12' });
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/servicedesk/customer/portal/3/HELP-12', R), { kind: 'ticket', key: 'HELP-12' });
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/jira/software/c/projects/PLAT/boards/1?selectedIssue=PLAT-5', R), { kind: 'ticket', key: 'PLAT-5' });
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/secure/RapidBoard.jspa?rapidView=1&selectedIssue=PLAT-5', R), { kind: 'ticket', key: 'PLAT-5' });
  assert.deepStrictEqual(L.classify('https://example.atlassian.net/issues/?jql=project%3DPLAT&selectedIssue=PLAT-5', R), { kind: 'ticket', key: 'PLAT-5' });
  // a site with a port
  assert.strictEqual(L.siteOrigin('https://jira.example.com:8443/'), 'https://jira.example.com:8443');
  const P = { site: 'https://jira.example.com:8443', pages: true };
  assert.deepStrictEqual(L.classify('https://jira.example.com:8443/browse/PLAT-1', P), { kind: 'ticket', key: 'PLAT-1' });
  assert.strictEqual(L.classify('https://jira.example.com/browse/PLAT-1', P), null);
  const page = 'https://example.atlassian.net/wiki/spaces/OPS/pages/10987654321?focusedCommentId=4';
  assert.deepStrictEqual(L.classify(page, R), { kind: 'page', url: page });
  assert.strictEqual(L.classify(page, { ...R, pages: false }), null);
  assert.strictEqual(L.classify('https://example.atlassian.net/l/cp/AbC123', R), null);   // share links: the browser's
  assert.strictEqual(L.classify('https://example.atlassian.net/jira/dashboards/1', R), null);
  // the shapes and no more: a longer address under browse/ or the portal is not a ticket, nor a key whose project is not a
  // letter and at least one more letter, digit or _ (as Jira's project keys are)
  for (const u of ['https://example.atlassian.net/browse/PLAT-1/more', 'https://example.atlassian.net/servicedesk/customer/portal/3/HELP-12/more',
    'https://example.atlassian.net/browse/1PLAT-2', 'https://example.atlassian.net/browse/P-2'])
    assert.strictEqual(L.classify(u, R), null, 'not a ticket: ' + u);
  // classify refuses look-alikes
  for (const u of ['https://example.atlassian.net.evil.example/browse/PLAT-1', 'https://u@example.atlassian.net/browse/PLAT-1',
    'http://example.atlassian.net/browse/PLAT-1', 'https://example.atlassian.net:8443/browse/PLAT-1', 'not a url', '#'])
    assert.strictEqual(L.classify(u, R), null, u);
  assert.strictEqual(L.classify('https://example.atlassian.net/browse/PLAT-1', L.NO_RULES), null);
  assert(Object.isFrozen(L.NO_RULES));
  assert.deepStrictEqual(L.NO_RULES, { site: null, pages: false, projects: [] });
  assert.strictEqual(L.ASK_EVERY_MS, 300000);
  // and in a host's first minute, as the Jira part signs in and checks Confluence after the parts start (ruling 8)
  assert.deepStrictEqual(L.ASK_SOON_MS, [2000, 5000, 15000, 45000]);
  assert(Object.isFrozen(L.ASK_SOON_MS));
  // unwrapSafeLinks only unwraps Outlook's
  const wrap = (u) => 'https://nam12.safelinks.protection.outlook.com/?url=' + encodeURIComponent(u) + '&data=05';
  assert.strictEqual(L.unwrapSafeLinks(wrap(page)), page);
  assert.deepStrictEqual(L.classify(wrap(page), R), { kind: 'page', url: page });
  assert.strictEqual(L.classify(wrap('https://other.example.com/browse/PLAT-1'), R), null);
  for (const u of ['https://safelinks.protection.outlook.com.evil.example/?url=' + encodeURIComponent(page), 'https://nam12.safelinks.protection.outlook.com/?data=05'])
    assert.strictEqual(L.unwrapSafeLinks(u), u);
  // Outlook's wrapper is https: an http one is not unwrapped, and its link is not the Jira part's
  const plainWrap = 'http://nam12.safelinks.protection.outlook.com/?url=' + encodeURIComponent(page) + '&data=05';
  assert.strictEqual(L.unwrapSafeLinks(plainWrap), plainWrap, 'an http wrapper is not unwrapped');
  assert.strictEqual(L.classify(plainWrap, R), null, 'nor taken');
  // siteOrigin, isPlainClick
  assert.strictEqual(L.siteOrigin('https://example.atlassian.net/'), 'https://example.atlassian.net');
  for (const v of ['http://example.atlassian.net', 'https://u:p@example.atlassian.net', null, 42]) assert.strictEqual(L.siteOrigin(v), null);
  assert.strictEqual(L.isPlainClick({ button: 0 }), true);
  for (const k of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) assert.strictEqual(L.isPlainClick({ button: 0, [k]: true }), false);
  assert.strictEqual(L.isPlainClick({ button: 1 }), false);

  // linkTicketKeys word edges
  {
    const w = new JSDOM('<p>(PLAT-123456) PLAT-9. xPLAT-1 PLAT-1abc UTF-8 <code>PLAT-3</code> <a href="https://x.example">PLAT-4</a></p>').window;
    const d = w.document, p = d.querySelector('p'), before = p.textContent, opened = [];
    L.linkTicketKeys(p, ['PLAT'], d, (k) => opened.push(k));
    const made = [...p.querySelectorAll('a.jira-key')];
    assert.deepStrictEqual(made.map((a) => a.textContent), ['PLAT-123456', 'PLAT-9']);
    assert.strictEqual(made[0].title, 'Open PLAT-123456 in Jira');
    assert.strictEqual(made[0].getAttribute('href'), '#');
    made[0].dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    made[0].dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    assert.deepStrictEqual(opened, ['PLAT-123456', 'PLAT-123456']);
    L.linkTicketKeys(p, [], d, () => assert.fail('no keys'));
    assert.strictEqual(p.querySelectorAll('a.jira-key').length, 0);
    assert.strictEqual(p.textContent, before);
  }
  // a key in a button stays text: the button is the control
  {
    const w = new JSDOM('<p><button>PLAT-5</button> PLAT-6</p>').window;
    const d = w.document, p = d.querySelector('p');
    L.linkTicketKeys(p, ['PLAT'], d, () => {});
    assert.deepStrictEqual([...p.querySelectorAll('a.jira-key')].map((a) => a.textContent), ['PLAT-6'], 'a key in a button stays text');
  }
  // a key's click opens its ticket and goes no further: not to the row or message the key sits in
  {
    const w = new JSDOM('<div id="row"><p>see PLAT-6</p></div>').window;
    const d = w.document, row = d.getElementById('row'), opened = []; let reached = 0;
    row.addEventListener('click', () => reached++);
    L.linkTicketKeys(row, ['PLAT'], d, (k) => opened.push(k));
    row.querySelector('a.jira-key').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.deepStrictEqual([opened, reached], [['PLAT-6'], 0], 'a key\'s click goes no further than the key');
  }

  // askJira checks what it is given
  const vs = (answers) => {
    const calls = [];
    return { calls, commands: { executeCommand: async (cmd, ...args) => {
      calls.push([cmd, ...args]);
      const a = answers[cmd];
      if (a instanceof Error) throw a;
      return typeof a === 'function' ? a(...args) : a;
    } } };
  };
  assert.deepStrictEqual(await L.askJira(vs({ 'jay.linkRules': { site: 'https://example.atlassian.net/', pages: true, projects: ['PLAT', 'bad-1', 'PLAT', 'DEMO'] } })),
    { site: 'https://example.atlassian.net', pages: true, projects: ['DEMO', 'PLAT'] });
  assert.strictEqual((await L.askJira(vs({ 'jay.linkRules': { site: R.site, pages: 'yes', projects: [] } }))).pages, false);
  assert.strictEqual((await L.askJira(vs({ 'jay.linkRules': { pages: true, projects: [] } }))).pages, false);
  assert.deepStrictEqual(await L.askJira(vs({ 'jay.linkRules': new Error('command not found') })), L.NO_RULES);
  assert.deepStrictEqual(await L.askJira(vs({ 'jay.linkRules': null })), L.NO_RULES);

  // sameRules
  const A = { site: R.site, pages: true, projects: ['DEMO', 'PLAT'] };
  assert.strictEqual(L.sameRules(A, { site: R.site, pages: true, projects: ['DEMO', 'PLAT'] }), true);
  assert.strictEqual(L.sameRules(A, { ...A, site: 'https://other.example.com' }), false);
  assert.strictEqual(L.sameRules(A, { ...A, pages: false }), false);
  assert.strictEqual(L.sameRules(A, { ...A, projects: ['DEMO'] }), false);
  assert.strictEqual(L.sameRules(A, { ...A, projects: ['DEMO', 'PLAY'] }), false);

  // takeJiraClicks takes a plain click and stops it at the document
  {
    const w = new JSDOM('<body><a id="t" href="https://example.atlassian.net/browse/PLAT-1">t</a>' +
      '<a id="p" href="https://example.atlassian.net/wiki/spaces/OPS/pages/1">p</a>' +
      '<div contenteditable="true"><a id="e" href="https://example.atlassian.net/browse/PLAT-1">e</a></div></body>').window;
    const d = w.document, sent = []; let seen = 0;
    L.takeJiraClicks(d, () => R, (m) => sent.push(m));
    // what VS Code does with a click that reaches the window; here it only stops jsdom navigating, after noting the default
    let wasPrevented = null;
    w.addEventListener('click', (e) => { seen++; wasPrevented = e.defaultPrevented; e.preventDefault(); });
    const click = (id, init) => {
      const e = new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
      wasPrevented = null; d.getElementById(id).dispatchEvent(e);
      return { defaultPrevented: wasPrevented === null ? e.defaultPrevented : wasPrevented };
    };
    const e1 = click('t');
    assert.deepStrictEqual(sent, [{ type: 'openTicket', key: 'PLAT-1', url: 'https://example.atlassian.net/browse/PLAT-1' }]);
    assert.strictEqual(e1.defaultPrevented, true);
    assert.strictEqual(seen, 0);
    click('p');
    assert.deepStrictEqual(sent[1], { type: 'openPage', url: 'https://example.atlassian.net/wiki/spaces/OPS/pages/1' });
    assert.strictEqual(seen, 0);
    // leaves modified clicks
    sent.length = 0;
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const before = seen, e = click('t', init);
      assert.strictEqual(e.defaultPrevented, false, JSON.stringify(init));
      assert.strictEqual(seen, before + 1, JSON.stringify(init));
    }
    const before = seen, e = click('e');
    assert.strictEqual(e.defaultPrevented, false);
    assert.strictEqual(seen, before + 1);
    assert.deepStrictEqual(sent, []);
  }

  // takeJiraClicks judges and sends the link's resolved address (a.href), as VS Code's own click handler takes it, so what
  // the page takes the host accepts: an href with a space before it, or "https:" without its slashes, goes as https://…
  // (ruling 9). A link's address that is already whole goes as it is, a Safe Links wrapper too; an SVG link is left alone
  {
    const T = 'https://example.atlassian.net/browse/PLAT-1';
    const wrapped = 'https://nam02.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.atlassian.net%2Fwiki%2Fpages%2Fviewpage.action%3FpageId%3D123&data=05%7C01%7C';
    const w = new JSDOM('<body><a id="space" href=" https://example.atlassian.net/browse/PLAT-1">s</a>' +
      '<a id="bare" href="https:example.atlassian.net/browse/PLAT-1">b</a>' +
      `<a id="plain" href="${T}">p</a><a id="safe" href="${wrapped}">w</a>` +
      `<svg><a id="svg" href="${T}"><text>v</text></a></svg></body>`).window;
    const d = w.document, sent = [];
    L.takeJiraClicks(d, () => R, (m) => sent.push(m));
    w.addEventListener('click', (e) => e.preventDefault());   // jsdom would navigate
    const click = (id) => { const e = new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }); sent.length = 0; d.getElementById(id).dispatchEvent(e); return sent.slice(); };
    assert.deepStrictEqual(click('space'), [{ type: 'openTicket', key: 'PLAT-1', url: T }], 'a space before it: sent as https://…');
    assert.deepStrictEqual(click('bare'), [{ type: 'openTicket', key: 'PLAT-1', url: T }], '"https:" without its slashes: sent as https://…');
    assert.deepStrictEqual(click('plain'), [{ type: 'openTicket', key: 'PLAT-1', url: T }], 'a plain link: sent unchanged');
    assert.deepStrictEqual(click('safe'), [{ type: 'openPage', url: wrapped }], 'a Safe Links link: sent unchanged, wrapper and all');
    assert.deepStrictEqual(click('svg'), [], 'an SVG link, whose href is no string: left alone');
  }
  // a click a handler before the rules' has already prevented is left alone
  {
    const w = new JSDOM('<body><a id="t" href="https://example.atlassian.net/browse/PLAT-1">t</a></body>').window;
    const d = w.document, sent = [];
    w.addEventListener('click', (e) => e.preventDefault(), true);   // on the window, so before the document's listener
    L.takeJiraClicks(d, () => R, (m) => sent.push(m));
    d.getElementById('t').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    assert.deepStrictEqual(sent, [], 'a click already prevented is not taken');
  }

  // openThroughJira asks again at the click
  {
    const run = async (rules, open, url) => {
      const v = vs({ 'jay.linkRules': rules, 'jay.openTicket': open, 'jay.openPage': open });
      const opened = [];
      const result = await L.openThroughJira(v, url, (u) => opened.push(u));
      return { result, opened, calls: v.calls };
    };
    const ticket = 'https://example.atlassian.net/browse/OTHER-1';
    let r = await run(R, true, ticket);
    assert.deepStrictEqual([r.result, r.opened], ['ticket', []]);
    assert.deepStrictEqual(r.calls[1], ['jay.openTicket', 'OTHER-1']);
    r = await run(R, false, ticket);
    assert.deepStrictEqual([r.result, r.opened], ['browser', [ticket]]);
    r = await run(new Error('command not found'), true, ticket);
    assert.deepStrictEqual([r.result, r.opened, r.calls.length], ['browser', [ticket], 1]);
    r = await run({ site: 'https://other.example.com' }, true, ticket);
    assert.deepStrictEqual([r.result, r.opened, r.calls.length], ['browser', [ticket], 1]);
    const wrapped = wrap(page);
    r = await run(R, true, wrapped);
    assert.deepStrictEqual([r.result, r.opened], ['page', []]);
    assert.deepStrictEqual(r.calls[1], ['jay.openPage', page]);
    // an open that throws is a failed open
    const v = vs({ 'jay.linkRules': R, 'jay.openTicket': new Error('boom') });
    const opened = [];
    assert.strictEqual(await L.openThroughJira(v, ticket, (u) => opened.push(u)), 'browser');
    assert.deepStrictEqual(opened, [ticket]);
  }

  // openKey
  {
    const v = vs({ 'jay.linkRules': { site: R.site, pages: true, projects: ['PLAT'] }, 'jay.openTicket': true });
    assert.strictEqual(await L.openKey(v, 'PLAT-1'), true);
    assert.deepStrictEqual(v.calls.filter((c) => c[0] === 'jay.openTicket'), [['jay.openTicket', 'PLAT-1']]);
    const n = v.calls.length;
    assert.strictEqual(await L.openKey(v, 'DEMO-1'), false);
    assert.strictEqual(await L.openKey(v, 'UTF-8'), false);
    assert.strictEqual(v.calls.slice(n).filter((c) => c[0] === 'jay.openTicket').length, 0);
    const no = vs({ 'jay.linkRules': { site: R.site, pages: true, projects: ['PLAT'] }, 'jay.openTicket': 'yes' });
    assert.strictEqual(await L.openKey(no, 'PLAT-1'), false);
  }

  // copies are the same
  const src = fs.readFileSync(path.join(root, 'src', 'jiraLinks.js'));
  assert(!src.includes('</script'), 'it is written into pages');
  for (const part of ['agents', 'teams', 'email', 'jira', 'repos'])
    assert(src.equals(fs.readFileSync(path.join(root, 'parts', part, 'src', 'jiraLinks.js'))), part + ' has a different copy');

  console.log('jiraLinks.test.js passed');
})().catch((e) => { console.error(e); process.exit(1); });
