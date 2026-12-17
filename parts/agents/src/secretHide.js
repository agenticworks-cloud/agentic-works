'use strict';
// Hiding secrets in the copies a part writes for agents to read (note 123). The same bytes in the Teams, Email, Jira,
// Repos, Pull requests and Agents parts (parts never require each other); edit it only in parts/teams/src and copy it.
// It uses secretCheck.js, copied beside it from parts/agents/src. The Agents part also uses it to hide the texts of an
// MCP answer, for aw-mcp-filter (note 124).
const { findSecrets, ignoreTest, sha256Hex, RULES } = require('./secretCheck');

const RANDOM = 'random';
const SECRET_WORDS = new Set(['secret', 'password', 'passwd', 'pwd', 'token', 'key', 'credential', 'credentials', 'apikey']);
// the longest value a holder keeps (the window, a part), in characters as JavaScript counts them: a longer find is
// hidden all the same, with the short placeholder, since no handle could fetch it (note 123)
const MAX_HELD_VALUE = 4096;

const placeholder = (rule, handle) => '[secret hidden: ' + rule + (handle ? ', handle ' + handle : '') + ']';
/** A value's handle, or null where it gets none: no handle function, or a value too long to be held. */
const heldHandle = (handleOf, value) => (handleOf && value.length <= MAX_HELD_VALUE ? handleOf(value) : null);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
// a placeholder, as findSecrets knows one (its `]` perhaps written \]): the last pass leaves it as it is, so a held
// value that is one of its words (`password: assignment`) is not hidden inside it
const PLACEHOLDER = '\\[secret hidden: (?:' + RULES.map((r) => escapeRe(r.name)).join('|') + ')(?:, handle [a-z2-7]{6})?\\\\?\\]';
// the characters HTML writes as entities, as a cleaned page writes them
const AS_HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
// what HTML's entities stand for, as Repos' clean.js reads them; one not here is read as it is written
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: String.fromCharCode(0xa0), AMP: '&', LT: '<', GT: '>', QUOT: '"' };
const ENTITY = /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z]+));/y;
// a tag as HTML writes one, `<`, its name and its attributes, then `>`; what is not one is text
const TAG = /<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>=`]+))?)*)\s*\/?>/y;
const ATTR = /\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g;
// the tags a page ends a line at, and a table's cells, which stand side by side on their row's line
const LINE_TAGS = new Set(['br', 'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'hr', 'details', 'summary']);
const CELL_TAGS = new Set(['td', 'th']);

/** The entity at html[i], as [what it stands for, its length], when it ends by `end`; null for none, or one not known. */
function entityAt(html, i, end) {
  ENTITY.lastIndex = i;
  const m = ENTITY.exec(html);
  if (!m || i + m[0].length > end) return null;
  if (m[3] !== undefined) return Object.prototype.hasOwnProperty.call(ENTITIES, m[3]) ? [ENTITIES[m[3]], m[0].length] : null;
  const n = m[1] !== undefined ? Number(m[1]) : parseInt(m[2], 16);
  return [n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : String.fromCharCode(0xfffd), m[0].length];
}

/**
 * A unit of HTML as its page reads, for the rules: its text, the tags off and the entities decoded, a line ended where
 * the page ends one and a table's cells a tab apart on their row's line; then each attribute's value, on a line of its
 * own. What is not a tag is read as text, a comment too, since an agent reads it in the copy. from[k] is the span of
 * the HTML, [start, end), that text[k] came from; null where a tag stands.
 */
function htmlText(html) {
  let text = '';
  const from = [];
  const put = (s, span) => { text += s; for (let k = 0; k < s.length; k++) from.push(span); };
  const read = (a, b) => {   // html[a, b) as text
    for (let i = a; i < b; ) {
      const e = html[i] === '&' ? entityAt(html, i, b) : null;
      if (e) { put(e[0], [i, i + e[1]]); i += e[1]; } else { put(html[i], [i, i + 1]); i++; }
    }
  };
  const values = [];   // where each attribute's value stands
  let i = 0, at = 0;   // at: where the text not yet read starts
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    TAG.lastIndex = lt;
    const m = TAG.exec(html);
    if (!m) { i = lt + 1; continue; }
    read(at, lt);
    const name = m[2].toLowerCase();
    if (LINE_TAGS.has(name)) put('\n', null); else if (CELL_TAGS.has(name)) put('\t', null);
    const base = lt + 1 + m[1].length + m[2].length;
    ATTR.lastIndex = 0;
    for (let a; (a = ATTR.exec(m[3])); ) {
      const v = a[1] !== undefined ? a[1] : a[2] !== undefined ? a[2] : a[3];
      if (v === undefined) continue;
      const end = base + a.index + a[0].length - (a[3] !== undefined ? 0 : 1);
      values.push([end - v.length, end]);
    }
    i = at = lt + m[0].length;
  }
  read(at, html.length);
  for (const [a, b] of values) { put('\n', null); read(a, b); }
  return { text, from };
}

/** Is the `random` find at `start` hidden for its words: a secret word in the letter runs before it on its line? */
function afterSecretWord(text, start) {
  const line = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
  return line.split(/[^\p{L}]+/u).some((w) => SECRET_WORDS.has(w.toLowerCase()));
}

/**
 * The finds in one unit that are to be hidden. A unit that is one of several read as one (hideTexts) passes its `finds`
 * already made, and `named` for them all; `keep(find)` says a random find that stays (an id's value).
 */
function hiddenFinds(text, exceptions, { finds, named, keep } = {}) {
  const ignore = (exceptions && exceptions.ignore) || [];
  const allowed = new Set((exceptions && exceptions.allowed) || []);
  finds = finds || findSecrets(text, { ignore });
  if (named === undefined) named = finds.some((f) => f.rule !== RANDOM);
  return finds.filter((f) => (f.rule !== RANDOM || ((named || afterSecretWord(text, f.start)) && !(keep && keep(f))))
    && !(allowed.size && allowed.has(sha256Hex(f.value))));
}

/**
 * The notice's lines: what an agent is told about the placeholders it sees.
 * @param {{ shim?: string|null, markdown?: boolean }} [opts]  shim: the path of aw-secret; markdown: `> ` lines
 * @returns {string[]}
 */
function notice({ shim, markdown } = {}) {
  const p = markdown ? '> ' : '# ';
  const lines = [];
  if (shim) {
    const q = "'" + String(shim).replace(/'/g, "'\\''") + "'";
    lines.push(p + 'Values shown as [secret hidden: <rule>, handle <h>] were kept out of this copy; the user sees them in the tab.');
    lines.push(p + 'To use one, fetch it in the command itself: v="$(' + q + ' <h>)" || exit 1, then put "$v" where the');
    lines.push(p + 'value goes. A script can be given "$v" but cannot fetch a value itself. The user is asked first.');
  } else {
    lines.push(p + 'Values shown as [secret hidden: <rule>] were kept out of this copy; the user sees them in the tab.');
  }
  lines.push(p + 'Do not read the message again through another tool to see a value.');
  return lines;
}

/** `text` with the notice after its leading `#` lines; for `markdown`, after the title line, as a quote. */
function withNotice(text, { shim, markdown } = {}) {
  const lines = String(text).split('\n');
  const lead = notice({ shim, markdown });
  if (markdown) {
    const after = lines.length > 1 && lines[1] !== '' ? [''] : [];
    lines.splice(1, 0, '', ...lead, ...after);
  } else {
    let i = 0;
    while (i < lines.length && lines[i].startsWith('#')) i++;
    lines.splice(i, 0, ...lead);
  }
  return lines.join('\n');
}

/**
 * `text` with every whole occurrence of the values hidden, longest first, as it is or as HTML writes it (& as &amp;, and
 * the other four as AS_HTML has them); a placeholder is matched first and kept. `onHit(x)` is told of each value hidden.
 * @param {string} text
 * @param {Array<{ value: string, rule: string, handle: string|null }>} values
 * @param {(x: object) => void} [onHit]
 */
function hideWholeValues(text, values, onHit) {
  if (!values.length) return text;
  const byValue = [...values].sort((a, b) => b.value.length - a.value.length);
  const written = (v) => [...v].map((ch) => (AS_HTML[ch] ? '(?:' + escapeRe(ch) + '|' + AS_HTML[ch] + ')' : escapeRe(ch))).join('');
  const re = new RegExp('(' + PLACEHOLDER + ')|(?<![\\p{L}\\p{N}])(?:' + byValue.map((x) => '(' + written(x.value) + ')').join('|') + ')(?![\\p{L}\\p{N}])', 'gu');
  return text.replace(re, (v, kept, ...groups) => {
    if (kept !== undefined) return v;
    const x = byValue[groups.slice(0, byValue.length).findIndex((g) => g !== undefined)];
    if (onHit) onHit(x);
    return placeholder(x.rule, x.handle);
  });
}

/**
 * Builds a copy and hides its secrets. `format` makes the text, passing each unit people wrote through `hide`, or
 * through `hide.html` for a unit of HTML (a PR's body, cleaned): that is read as its page reads (htmlText), and what the
 * rules find there is hidden in the HTML, and held as it reads, its entities decoded. A value over 4,096 characters
 * gets no handle: it is in `held`, with a null handle, but no holder keeps it.
 * @param {(hide: ((unit: string, where?: { from?: string, time?: string }) => string)
 *   & { html: (unit: string, where?: { from?: string, time?: string }) => string }) => string} format
 * @param {{ exceptions?: { ignore?: string[], allowed?: string[] }, handleOf?: ((value: string) => string)|null,
 *   shim?: string|null, markdown?: boolean }} [opts]
 * @returns {{ text: string, held: Array<{ handle: string|null, value: string, rule: string, where: object }> }}
 */
function hideCopy(format, { exceptions, handleOf, shim, markdown } = {}) {
  const heldBy = new Map();   // value -> held, one per distinct value
  const holdOf = (f, where) => {
    if (!heldBy.has(f.value)) {
      const w = {};
      if (where && where.from !== undefined) w.from = where.from;
      if (where && where.time !== undefined) w.time = where.time;
      heldBy.set(f.value, { handle: heldHandle(handleOf, f.value), value: f.value, rule: f.name, where: w });
    }
    return heldBy.get(f.value);
  };
  const hide = (unit, where) => {
    unit = String(unit);
    const finds = hiddenFinds(unit, exceptions);
    let out = unit;
    for (let i = finds.length - 1; i >= 0; i--) {
      const held = holdOf(finds[i], where);
      out = out.slice(0, finds[i].start) + placeholder(held.rule, held.handle) + out.slice(finds[i].end);
    }
    return out;
  };
  hide.html = (unit, where) => {
    unit = String(unit);
    const { text: read, from } = htmlText(unit);
    const finds = hiddenFinds(read, exceptions);
    const edits = [];   // [start, end, what goes there] in the HTML
    for (let i = finds.length - 1; i >= 0; i--) {
      const held = holdOf(finds[i], where);
      // the HTML the find came from, in runs that a tag between ends: the first run takes the placeholder, the others
      // are emptied, and the tags stay
      const runs = [];
      for (let k = finds[i].start; k < finds[i].end; k++) {
        const r = from[k], last = runs[runs.length - 1];
        if (!r) continue;
        if (last && r[0] >= last[0] && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else runs.push([r[0], r[1]]);
      }
      runs.forEach(([a, b], n) => edits.push([a, b, n ? '' : placeholder(held.rule, held.handle)]));
    }
    let out = unit;
    for (const [a, b, s] of edits.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + s + out.slice(b);
    return out;
  };
  let text = String(format(hide));
  const held = [...heldBy.values()];
  if (held.length) {
    text = hideWholeValues(text, held);
    text = withNotice(text, { shim, markdown });
  }
  return { text, held };
}

// an id's name as a line shows it before a value (`| id: `, `"driveId": "`, `item_id=`)
const ID_BEFORE = /(?:^|[^A-Za-z0-9_])(id|[A-Za-z0-9_]*(?:Id|_id|ID))["']?[ \t]*[:=][ \t]*["']?$/;
// the same as the find's own start: the random rule takes `item_id=` into a value, as `=` is one of its characters
const ID_OWN = /^(id|[A-Za-z0-9_]*(?:Id|_id|ID))=/;
const ID_NAME = /^(?:id|[A-Za-z0-9_]*(?:Id|_id|ID))$/;

/**
 * Is `name` an id's name, one that holds no secret word (`accessKeyId` and `AWS_ACCESS_KEY_ID` do) and is no session
 * or cookie (`JSESSIONID`, `sessionId`, `cookie_id`)?
 */
function isIdName(name) {
  if (!ID_NAME.test(name) || /session|sessid|cookie/i.test(name)) return false;
  return !name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split('_').some((w) => SECRET_WORDS.has(w));
}

/**
 * The texts of one answer hidden as one unit: a named find in any text lets the random ones in all of them be hidden.
 * Every other whole occurrence of a hidden value, and of a `known` one, is hidden too. A value the exceptions cover (its
 * SHA-256 in `allowed`, or an `ignore` expression matching it in full) is never hidden, a `known` one no more than a
 * find. With `keepIds`, a random find that is an id's value stays: after `id:` or `fooId=` on its line, or the whole
 * text under an id's `fields` name. A find over 4,096 characters gets no handle, and is in `held` with a null one. No
 * notice is added.
 * @param {string[]} texts
 * @param {{ exceptions?: { ignore?: string[], allowed?: string[] }, handleOf?: ((value: string) => string)|null,
 *   keepIds?: boolean, fields?: Array<string|null>, known?: Array<{ value: string, rule: string, handle: string|null }> }} [opts]
 *   fields[i]: the key texts[i] stood under, or null
 * @returns {{ texts: string[], held: Array<{ handle: string|null, value: string, rule: string }> }}
 */
function hideTexts(texts, { exceptions, handleOf, keepIds, fields, known } = {}) {
  const ignore = (exceptions && exceptions.ignore) || [];
  const units = texts.map(String);
  const found = units.map((t) => findSecrets(t, { ignore }));
  const named = found.some((finds) => finds.some((f) => f.rule !== RANDOM));
  const isId = (text, f, i) => {
    // the line before the find; or, `=` being a character the random rule reads in a value, the find's own `name=`
    const m = ID_BEFORE.exec(text.slice(text.lastIndexOf('\n', f.start - 1) + 1, f.start)) || ID_OWN.exec(f.value);
    if (m && isIdName(m[1])) return true;
    const field = fields && fields[i];
    return f.start === 0 && f.end === text.length && typeof field === 'string' && isIdName(field);
  };
  // a known value the exceptions cover is left out, as findSecrets and hiddenFinds leave out a find they cover
  const ignored = ignoreTest(ignore), allowed = new Set((exceptions && exceptions.allowed) || []);
  known = (known || []).filter((x) => !ignored(x.value) && !(allowed.size && allowed.has(sha256Hex(x.value))));
  const knownBy = new Map(known.map((x) => [x.value, x]));
  // a value the window already holds keeps its handle; the find's rule stands
  const handleFor = (v) => (knownBy.has(v) ? knownBy.get(v).handle : heldHandle(handleOf, v));
  const heldBy = new Map();   // value -> held, one per distinct value
  const out = units.map((text, i) => {
    const finds = hiddenFinds(text, exceptions, { finds: found[i], named, keep: keepIds ? (f) => isId(text, f, i) : undefined });
    let hidden = text;
    for (let k = finds.length - 1; k >= 0; k--) {
      const f = finds[k];
      if (!heldBy.has(f.value)) heldBy.set(f.value, { handle: handleFor(f.value), value: f.value, rule: f.name });
      hidden = hidden.slice(0, f.start) + placeholder(f.name, heldBy.get(f.value).handle) + hidden.slice(f.end);
    }
    return hidden;
  });
  // the held values in text order: finds are held right to left within a text, so put them back in position order
  const inOrder = new Map();
  found.forEach((finds, i) => { for (const f of finds) if (heldBy.has(f.value) && !inOrder.has(f.value)) inOrder.set(f.value, heldBy.get(f.value)); });
  const held = [...inOrder.values()];
  const values = [...held];
  for (const x of known) if (!inOrder.has(x.value)) values.push({ handle: x.handle, value: x.value, rule: x.rule });
  const extra = new Map();
  const result = out.map((text) => hideWholeValues(text, values, (x) => { if (!inOrder.has(x.value) && !extra.has(x.value)) extra.set(x.value, x); }));
  return { texts: result, held: [...held, ...extra.values()] };
}

/** One unit of text, hidden (no notice, nothing held). */
function hideText(text, { exceptions, handleOf } = {}) {
  let out = String(text);
  const finds = hiddenFinds(out, exceptions);
  for (let i = finds.length - 1; i >= 0; i--) out = out.slice(0, finds[i].start) + placeholder(finds[i].name, heldHandle(handleOf, finds[i].value)) + out.slice(finds[i].end);
  return out;
}

const NONE = () => ({ exceptions: { ignore: [], allowed: [] }, handleOf: null, shim: null });

/**
 * What a part uses to hide, and to tell the secret service what its copies hold. `use` is what
 * `context.services.use('secretValues')` returns, or undefined (a part's own tests). A value over 4,096 characters is
 * neither kept nor sent.
 */
function holderFor(use) {
  const keys = new Map();   // key -> { item, held }
  let service = use ? use.value : undefined;
  const send = (key, { item, held }) => {
    if (service) service.hold(key, held.map((x) => ({ handle: x.handle, value: x.value, rule: x.rule, where: { item, ...x.where } })));
  };
  const sub = use && use.onDidChange ? use.onDidChange((v) => {
    service = v || undefined;
    if (service) for (const [key, entry] of keys) send(key, entry);
  }) : null;
  return {
    hiding() {
      if (!service) return NONE();
      const ex = (service.exceptions && service.exceptions()) || {};
      return { exceptions: { ignore: ex.ignore || [], allowed: ex.allowed || [] }, handleOf: service.handleOf || null, shim: service.shim || null };
    },
    hold(key, item, held) {
      const entry = { item, held: (held || []).filter((x) => x && typeof x.value === 'string' && x.value.length <= MAX_HELD_VALUE) };
      keys.set(key, entry);
      send(key, entry);
    },
    release(key) {
      keys.delete(key);
      if (service) service.release(key);
    },
    releaseAll() { for (const key of [...keys.keys()]) this.release(key); },
    dispose() { if (sub) sub.dispose(); },
  };
}

module.exports = { hideText, hideCopy, hideTexts, notice, withNotice, holderFor, MAX_HELD_VALUE };
