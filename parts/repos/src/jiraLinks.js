'use strict';
// Which links are the Jira part's (note 411): the rules, shared by every part's host (Node) and its pages (`self.jiraLinks`,
// this file's source written into the page). The same file, byte for byte, is in src/ of the root and of each part.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.jiraLinks = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const NO_RULES = Object.freeze({ site: null, pages: false, projects: [] });
  const ASK_EVERY_MS = 300000;
  // and in a host's first minute: the parts start together, and the Jira part has a site only once it has signed in, and
  // shows pages only once Confluence's check has passed
  const ASK_SOON_MS = Object.freeze([2000, 5000, 15000, 45000]);
  const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
  const PROJECT_RE = /^[A-Z][A-Z0-9_]+$/;
  const KEY_ANY = /^[A-Za-z][A-Za-z0-9_]+-\d+$/;

  const parse = (value) => { try { return new URL(String(value)); } catch (e) { return null; } };

  /** The origin of an `https:` address with no user name or password, its port with it if it has one; else null. */
  function siteOrigin(value) {
    if (typeof value !== 'string') return null;
    const u = parse(value.trim());
    if (!u || u.protocol !== 'https:' || u.username || u.password) return null;
    return u.origin;
  }

  /** The address inside an Outlook Safe Links wrapper (its `url` parameter); any other address as it is. */
  function unwrapSafeLinks(url) {
    const u = parse(url);
    if (!u || u.protocol !== 'https:') return url;
    const h = u.hostname.toLowerCase();
    if (h !== 'safelinks.protection.outlook.com' && !h.endsWith('.safelinks.protection.outlook.com')) return url;
    const inner = u.searchParams.get('url');
    return inner ? inner : url;
  }

  /** What a link is: a ticket (with its key), a page (with its address, unwrapped), or neither (null). */
  function classify(url, rules) {
    const site = rules && siteOrigin(rules.site);
    if (!site || typeof url !== 'string') return null;
    const inner = unwrapSafeLinks(url);
    const u = parse(inner);
    if (!u || u.protocol !== 'https:' || u.username || u.password || u.origin !== site) return null;
    const segs = u.pathname.split('/').filter(Boolean);
    const key = (s) => (s && KEY_ANY.test(s) ? s.toUpperCase() : null);
    let k = null;
    if (segs[0] === 'browse' && segs.length === 2) k = key(segs[1]);
    else if (segs[0] === 'jira') k = key(segs[segs.length - 1]);
    else if (segs[0] === 'servicedesk' && segs[1] === 'customer' && segs[2] === 'portal' && segs.length === 5) k = key(segs[4]);
    k = k || key(u.searchParams.get('selectedIssue'));   // a board or a list with the ticket open beside it, on any path
    if (k) return { kind: 'ticket', key: k };
    if (rules.pages === true && segs[0] === 'wiki' && u.pathname.startsWith('/wiki/')) return { kind: 'page', url: inner };
    return null;
  }

  /** A click the Jira part may take: the main button, no modifier. */
  function isPlainClick(e) {
    return !!e && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
  }

  /**
   * Jira ticket keys in drawn text become links: `PROJECT-123` as a whole word, for a PROJECT in `projects` (the ones the Jira
   * part knows). Text in code, in a link, or in a button is left alone. Links an earlier pass made are undone first, so it can be
   * run again as the list changes; with no projects the text is as it was. Written into the page as source, and every key
   * becomes a text node: no markup is parsed.
   * @param {Element} root
   * @param {string[]} projects
   * @param {Document} doc
   * @param {(key: string) => void} onTicket
   */
  function linkTicketKeys(root, projects, doc, onTicket) {
    const known = new Set(projects || []);
    const made = root.querySelectorAll('a.jira-key');
    if (!known.size && !made.length) return root;      // nothing to link and nothing to undo: without jay, no cost per delta
    for (const a of [...made]) a.replaceWith(doc.createTextNode(a.textContent));
    root.normalize();
    if (!known.size) return root;
    const KEY = /(?<![A-Za-z0-9_-])([A-Z][A-Z0-9_]+)-(\d+)(?![A-Za-z0-9_])/g;
    const skip = (n) => /^(A|CODE|PRE|BUTTON|KBD|SAMP)$/.test(n.nodeName) || (n.classList && n.classList.contains('tag'));
    const split = (t) => {
      const s = t.nodeValue; let at = 0, m, f = null;
      const re = new RegExp(KEY.source, 'g');
      while ((m = re.exec(s))) {
        if (!known.has(m[1])) continue;
        f = f || doc.createDocumentFragment();
        if (m.index > at) f.append(doc.createTextNode(s.slice(at, m.index)));
        const key = m[0], a = doc.createElement('a');
        a.className = 'jira-key'; a.href = '#'; a.title = 'Open ' + key + ' in Jira'; a.textContent = key;
        a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onTicket(key); });
        f.append(a); at = m.index + key.length;
      }
      if (!f) return;
      if (at < s.length) f.append(doc.createTextNode(s.slice(at)));
      t.replaceWith(f);
    };
    const walk = (n) => { for (const c of [...n.childNodes]) { if (c.nodeType === 3) split(c); else if (c.nodeType === 1 && !skip(c)) walk(c); } };
    walk(root);
    return root;
  }

  /**
   * A plain click on a link to one of the Jira site's tickets (or pages, while `rules.pages`) is sent to the host, and goes no
   * further than the document: VS Code opens any link clicked in a webview, on the window, whether or not the page prevents the
   * default, so it would open the browser as well. A capture listener prevents the default and marks the event; a bubble
   * listener stops the marked event, after the page's own handlers have had it. The link's address is the one the document
   * resolves (`a.href`), as VS Code's own click handler takes it, so the host gets an `https://` address it accepts; an SVG
   * link, whose `href` is no string, is left alone.
   * @param {Document} doc
   * @param {() => {site, pages}} getRules
   * @param {(msg: object) => void} send
   */
  function takeJiraClicks(doc, getRules, send) {
    const taken = new WeakSet();
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented || !isPlainClick(e)) return;
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a || a.closest('[contenteditable="true"]')) return;
      const href = a.href;
      if (typeof href !== 'string') return;
      const found = classify(href, getRules());
      if (!found) return;
      e.preventDefault(); taken.add(e);
      send(found.kind === 'ticket' ? { type: 'openTicket', key: found.key, url: href } : { type: 'openPage', url: href });
    }, true);
    doc.addEventListener('click', (e) => { if (taken.has(e)) e.stopPropagation(); });
  }

  /** The Jira part's rules, checked: `{site, pages, projects}`; without the part, NO_RULES. */
  async function askJira(vscode) {
    try {
      const v = await vscode.commands.executeCommand('jay.linkRules');
      if (!v || typeof v !== 'object') return NO_RULES;
      const site = siteOrigin(v.site);
      const projects = [...new Set((Array.isArray(v.projects) ? v.projects : []).filter((p) => typeof p === 'string' && PROJECT_RE.test(p)))].sort();
      return { site, pages: !!site && v.pages === true, projects };
    } catch (e) { return NO_RULES; }
  }

  const done = async (vscode, command, arg) => {
    try { return (await vscode.commands.executeCommand(command, arg)) === true; } catch (e) { return false; }
  };

  /** Opens a link in the Jira part if it is one of its site's, else (or if the part cannot) with `openBrowser(url)` as written. */
  async function openThroughJira(vscode, url, openBrowser) {
    const found = classify(url, await askJira(vscode));
    if (found && found.kind === 'ticket' && await done(vscode, 'jay.openTicket', found.key)) return 'ticket';
    if (found && found.kind === 'page' && await done(vscode, 'jay.openPage', found.url)) return 'page';
    openBrowser(url);
    return 'browser';
  }

  /** Opens a ticket by its key in the Jira part, only if its project is one the part knows. */
  async function openKey(vscode, key) {
    if (typeof key !== 'string' || !KEY_RE.test(key)) return false;
    const rules = await askJira(vscode);
    if (!rules.projects.includes(key.slice(0, key.lastIndexOf('-')))) return false;
    return done(vscode, 'jay.openTicket', key);
  }

  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  function sameRules(a, b) {
    return !!a && !!b && a.site === b.site && a.pages === b.pages && same(a.projects || [], b.projects || []);
  }

  return { NO_RULES, ASK_EVERY_MS, ASK_SOON_MS, KEY_RE, siteOrigin, unwrapSafeLinks, classify, isPlainClick, linkTicketKeys, takeJiraClicks, askJira, openThroughJira, openKey, sameRules };
});
