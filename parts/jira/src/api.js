'use strict';
// The Jira Cloud REST calls jay needs, normalized to the shapes the rest of the extension uses.
const FIELDS = 'summary,status,assignee,reporter,issuetype,parent,labels,priority,duedate,timetracking,created,updated';
const R = '/rest/api/3';

const person = (u) => (u ? { accountId: u.accountId, displayName: u.displayName } : null);
// person plus what Needs you reads: whether it is an app, and the 48px avatar
const before = (at, since) => Date.parse(at) < Date.parse(since);
const who = (u) => (u ? { accountId: u.accountId, displayName: u.displayName, accountType: u.accountType, avatar: (u.avatarUrls && u.avatarUrls['48x48']) || null } : null);

// description is left undefined when the search didn't ask for it, so callers can tell "not fetched" from "empty"
function issueOf(raw, withDescription = true) {
  const f = raw.fields || {}; const t = f.issuetype || {}; const s = f.status || {};
  return {
    key: raw.key, id: raw.id, type: t.name, isEpic: t.hierarchyLevel === 1, isSubtask: !!t.subtask,
    summary: f.summary,
    status: { name: s.name, category: s.statusCategory && s.statusCategory.key },
    assignee: person(f.assignee), reporter: person(f.reporter),
    priority: f.priority ? { id: f.priority.id, name: f.priority.name } : null,
    estimate: (f.timetracking && f.timetracking.originalEstimate) || null,
    duedate: f.duedate || null, labels: f.labels || [], parentKey: f.parent ? f.parent.key : null,
    created: f.created, updated: f.updated, lastViewed: f.lastViewed || null, description: withDescription ? f.description || null : undefined,
  };
}
// the author with its type: Needs you also judges the comments the tree and the tabs read, and an app's never counts
const commentOf = (c) => ({ id: c.id, author: who(c.author), created: c.created, updated: c.updated, body: c.body });

const AGILE = '/rest/agile/1.0';
const NOT_A_SIGN_IN = { refresh: false };   // the Agile API: a refusal means "no Jira Software scopes", never "sign in again"
const SPRINT_FIELD = 'com.pyxis.greenhopper.jira:gh-sprint';   // Jira Software's Sprint field; others may have its name
const SPRINT_SEARCHES = 10;   // at most, for one project's open sprints
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

function createApi(http, auth) {
  const issuePath = (key) => `${R}/issue/${encodeURIComponent(key)}`;
  const filePath = (id) => `${R}/attachment/content/${encodeURIComponent(id)}`;
  const field = async (key, name) => ((await http.get(issuePath(key), { fields: name })).fields || {})[name];
  // every page of an Agile API list (startAt / isLast)
  // from: the first startAt; a page that says it is last, or an empty one, ends it
  async function agilePages(path, query, from = 0) {
    const out = [];
    for (let at = from; ;) {
      const page = (await http.get(path, { ...query, startAt: at, maxResults: 50 }, NOT_A_SIGN_IN)) || {};
      const values = page.values || [];
      out.push(...values); at += values.length;
      if (page.isLast || !values.length || (Number.isFinite(page.total) && at >= page.total)) return { out, page };
    }
  }
  // the Sprint field's id, null on a site without Jira Software: looked up once per sign-in
  let sprintField = null;
  const sprintFieldId = () => {
    if (!sprintField) {
      sprintField = http.get(`${R}/field`).then((all) => ((all || []).find((f) => f.schema && f.schema.custom === SPRINT_FIELD) || { id: null }).id);
      sprintField.catch(() => { sprintField = null; });
    }
    return sprintField;
  };
  return {
    myself: async () => { const u = await http.get(`${R}/myself`); return { ...person(u), emailAddress: u.emailAddress || null }; },
    async projects() {
      const out = [];
      for (;;) {
        const page = await http.get(`${R}/project/search`, { startAt: out.length, maxResults: 50 });
        const values = page.values || [];
        out.push(...values.map((p) => ({ key: p.key, name: p.name })));
        if (page.isLast || !values.length) return out;
      }
    },
    // max (optional): stop paging once that many are in, and never ask for more than are still missing
    async search(jql, { fields = FIELDS, max } = {}) {
      const out = []; let token;
      do {
        const body = { jql, fields: fields.split(','), maxResults: max ? Math.min(100, max - out.length) : 100 };
        if (token) body.nextPageToken = token;
        const page = await http.send('POST', `${R}/search/jql`, body, { read: true });
        out.push(...(page.issues || []).map((r) => issueOf(r, body.fields.includes('description'))));
        token = page.nextPageToken;
      } while (token && !(max && out.length >= max));
      return max ? out.slice(0, max) : out;
    },
    async issue(key) { return issueOf(await http.get(issuePath(key), { fields: FIELDS + ',description' })); },
    field,
    /** A ticket's files: { id, name, type, size } of each. */
    async attachments(key) {
      return (await field(key, 'attachment') || []).map((a) => ({ id: a.id, name: a.filename, type: a.mimeType, size: a.size }));
    },
    attachment: (id, max) => http.file(filePath(id), { max }),
    /** The id a text has this file by, or null. Jira's own list doesn't tell it: only the address of the file's bytes does. */
    async attachmentMedia(id) {
      const at = await http.fileAt(filePath(id)), m = at && UUID.exec(new URL(at).pathname);
      return m ? m[0].toLowerCase() : null;
    },
    async comments(key, { newest = 50 } = {}) {
      const r = await http.get(`${issuePath(key)}/comment`, { orderBy: '-created', maxResults: newest });
      return { comments: (r.comments || []).map(commentOf).reverse(), total: r.total };
    },
    // every comment created at or after sinceIso, oldest first: newest-first pages until one reaches back past it
    async commentsSince(key, sinceIso) {
      const out = [];
      for (let at = 0; ;) {
        const r = (await http.get(`${issuePath(key)}/comment`, { orderBy: '-created', maxResults: 100, startAt: at })) || {};
        const page = r.comments || [];
        out.push(...page.filter((c) => !before(c.created, sinceIso)));
        at += page.length;
        const oldest = page.length ? page[page.length - 1].created : null;
        if (!page.length || (oldest && before(oldest, sinceIso)) || (Number.isFinite(r.total) && at >= r.total)) break;
      }
      return out.map(commentOf).reverse();
    },
    // changelog entries created at or after sinceIso, oldest first: Jira lists them oldest first, so read from the last page back
    async changelog(key, sinceIso) {
      const path = `${issuePath(key)}/changelog`;
      const total = ((await http.get(path, { startAt: 0, maxResults: 1 })) || {}).total || 0;
      const out = [];
      for (let end = total; end > 0;) {
        const startAt = Math.max(0, end - 100);
        const page = ((await http.get(path, { startAt, maxResults: end - startAt })) || {}).values || [];
        out.unshift(...page.filter((e) => !before(e.created, sinceIso)));
        if (!page.length || startAt === 0 || page.some((e) => before(e.created, sinceIso))) break;
        end = startAt;
      }
      return out.map((e) => ({ id: e.id, author: who(e.author), created: e.created,
        // toName: the new value's name (a status, a resolution); a missing one is null, never Object's own toString
        items: (e.items || []).map((i) => ({ field: i.field, from: i.from, to: i.to, toName: typeof i.toString === 'string' ? i.toString : null })) }));
    },
    async issueForNeeds(key) {
      const raw = await http.get(issuePath(key), { fields: 'summary,created,description,creator,assignee,reporter' });
      const f = raw.fields || {};
      return { ...issueOf(raw), creator: who(f.creator), assignee: who(f.assignee) };
    },
    async comment(key, id) { return commentOf(await http.get(`${issuePath(key)}/comment/${encodeURIComponent(id)}`)); },
    async transitions(key) {
      const r = await http.get(`${issuePath(key)}/transitions`, { expand: 'transitions.fields' });
      return (r.transitions || []).map((t) => ({
        id: t.id, name: t.name,
        to: { name: t.to && t.to.name, category: t.to && t.to.statusCategory && t.to.statusCategory.key },
        hasScreen: Object.values(t.fields || {}).some((x) => x && x.required),
      }));
    },
    async assignable(key, query) { return (await http.get(`${R}/user/assignable/search`, { issueKey: key, query })).map(person); },
    async users(query) { return (await http.get(`${R}/user/search`, { query })).map(person); },
    async boards(projectKey) {
      return (await agilePages(`${AGILE}/board`, { projectKeyOrId: projectKey })).out.map((b) => ({ id: b.id, name: b.name, type: b.type }));
    },
    // Active and future sprints in full. Closed ones only from the end of the list, where Jira puts the most recent: the first
    // page tells the total, then one page from the end; a board's whole history would be read every 15 minutes otherwise.
    async sprints(boardId) {
      const path = `${AGILE}/board/${encodeURIComponent(boardId)}/sprint`;
      const open = (await agilePages(path, { state: 'active,future' })).out;
      const first = await http.get(path, { state: 'closed', startAt: 0, maxResults: 50 }, NOT_A_SIGN_IN) || {};
      const closed = first.values || [];
      if (!first.isLast && closed.length && Number.isFinite(first.total) && first.total > closed.length) {
        const size = first.maxResults || closed.length;
        closed.push(...(await agilePages(path, { state: 'closed' }, Math.max(closed.length, first.total - size))).out);
      } else if (!first.isLast && closed.length && !Number.isFinite(first.total)) {
        closed.push(...(await agilePages(path, { state: 'closed' }, closed.length)).out);   // no total given: read on
      }
      return [...open, ...closed].map((x) => ({ id: x.id, name: x.name, state: x.state, startDate: x.startDate || null, endDate: x.endDate || null }));
    },
    // The open sprints a project's tickets are in, read from the tickets' Sprint field: a sign-in without Jira Software's
    // scopes can't read boards, but can read that. Each search leaves out the sprints found, so that one with hundreds of
    // tickets hides no other. null on a site without Jira Software.
    async ticketSprints(projectKey) {
      const field = await sprintFieldId();
      if (!field) return null;
      const found = new Map();
      for (let n = 0; n < SPRINT_SEARCHES; n++) {
        const others = found.size ? ` AND sprint not in (${[...found.keys()].join(', ')})` : '';
        const jql = `project = ${JSON.stringify(String(projectKey))} AND sprint in openSprints()${others}`;
        const page = await http.send('POST', `${R}/search/jql`, { jql, fields: [field], maxResults: 50 }, { read: true }) || {};
        const before = found.size;
        for (const i of page.issues || []) {
          for (const x of (i.fields || {})[field] || []) if (x.state === 'active' && Number.isInteger(x.id)) found.set(x.id, x);
        }
        if (!page.nextPageToken || found.size === before) break;
      }
      return [...found.values()].map((x) => ({ id: x.id, name: x.name, state: x.state, boardId: x.boardId || null, startDate: x.startDate || null, endDate: x.endDate || null }));
    },
    async versions(projectKey) {
      return ((await http.get(`${R}/project/${encodeURIComponent(projectKey)}/versions`)) || [])
        .map((v) => ({ id: String(v.id), name: v.name, released: !!v.released, archived: !!v.archived, releaseDate: v.releaseDate || null }));
    },
    async priorities() { return (await http.get(`${R}/priority`)).map((p) => ({ id: p.id, name: p.name })); },
    async setFields(key, fields) { await http.send('PUT', issuePath(key), { fields }); },
    async transition(key, id) { await http.send('POST', `${issuePath(key)}/transitions`, { transition: { id } }); },
    async addComment(key, adf) { return commentOf(await http.send('POST', `${issuePath(key)}/comment`, { body: adf })); },
    async editComment(key, id, adf) { return commentOf(await http.send('PUT', `${issuePath(key)}/comment/${encodeURIComponent(id)}`, { body: adf })); },
    async remoteLinks(key) { return ((await http.get(`${issuePath(key)}/remotelink`)) || []).map((l) => ({ url: l.object.url, title: l.object.title || l.object.url })); },
    browseUrl: (key) => auth.siteUrl() + '/browse/' + key,
  };
}

module.exports = { FIELDS, createApi, person, who };
