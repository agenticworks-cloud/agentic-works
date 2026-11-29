'use strict';
// GitHub's rendered HTML, cleaned before a repo's tab draws it (note 106, "The PR page": PR text is not trusted).
// Anyone can write a PR or a comment, so nothing from GitHub reaches the page as it came: the HTML is read here, in
// one pass, and built again from only the allowed tags, only the allowed attributes with their values checked, and
// all text escaped.

const ALLOWED = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'del', 's',
  'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'sup',
  'sub', 'kbd', 'span', 'div', 'a', 'img']);
const VOID = new Set(['br', 'hr', 'img']);
// Tags whose content goes with them. These hold raw text up to their own end tag; the next ones hold markup, so a
// nested one of the same name is counted. embed has no content: only its tag goes, as with any tag not allowed.
const RAW_TEXT = new Set(['script', 'style', 'iframe', 'noscript', 'textarea', 'title']);
const WITH_CONTENT = new Set(['object', 'template', 'svg', 'math', 'select']);
const FOREIGN = new Set(['svg', 'math']);   // where <x/> has no content
const RAW_END = new Map([...RAW_TEXT].map((t) => [t, new RegExp(`</${t}(?=[\\t\\n\\f\\r />])`, 'ig')]));
const COMMENT_END = /--!?>/g;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00a0', AMP: '&', LT: '<', GT: '>', QUOT: '"' };
const ESCAPED = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };

const isSpace = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\f' || ch === '\r';
const isLetter = (ch) => ch !== undefined && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z'));
const escape = (t) => t.replace(/[&<>"']/g, (ch) => ESCAPED[ch]);

/** Entities to the text they stand for; one this does not know stays as it is written. */
function decode(t) {
  return t.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z]+));/g, (m, dec, hex, name) => {
    if (name !== undefined) return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : m;
    const n = dec !== undefined ? Number(dec) : parseInt(hex, 16);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
  });
}

const skipPast = (s, j) => { const e = s.indexOf('>', j); return e < 0 ? s.length : e + 1; };

function commentEnd(s, i) {
  if (s.startsWith('<!-->', i)) return i + 5;
  if (s.startsWith('<!--->', i)) return i + 6;
  COMMENT_END.lastIndex = i + 4;
  const m = COMMENT_END.exec(s);
  return m ? m.index + m[0].length : s.length;
}

/**
 * The tag at s[i] (`<` and a letter, or `</` and a letter): its name in lower case, its attributes decoded (the first
 * of two with one name), whether it ends in `/>`, and where it ends. Null when the input ends inside it.
 */
function readTag(s, i) {
  let j = i + 1;
  const end = s[j] === '/';
  if (end) j++;
  let k = j;
  while (k < s.length && !isSpace(s[k]) && s[k] !== '/' && s[k] !== '>') k++;
  const name = s.slice(j, k).toLowerCase();
  const attrs = new Map();
  let selfClosing = false;
  j = k;
  for (;;) {
    while (j < s.length && (isSpace(s[j]) || s[j] === '/')) { if (s[j] === '/' && s[j + 1] === '>') selfClosing = true; j++; }
    if (j >= s.length) return null;
    if (s[j] === '>') return { name, end, attrs, selfClosing, next: j + 1 };
    let a = j + 1;   // a first '=' belongs to the name
    while (a < s.length && !isSpace(s[a]) && s[a] !== '/' && s[a] !== '>' && s[a] !== '=') a++;
    const attr = s.slice(j, a).toLowerCase();
    j = a;
    while (j < s.length && isSpace(s[j])) j++;
    let value = '';
    if (s[j] === '=') {
      j++;
      while (j < s.length && isSpace(s[j])) j++;
      const q = s[j];
      if (q === '"' || q === '\'') {
        const e = s.indexOf(q, j + 1);
        if (e < 0) return null;
        value = s.slice(j + 1, e);
        j = e + 1;
      } else {
        let e = j;
        while (e < s.length && !isSpace(s[e]) && s[e] !== '>') e++;
        value = s.slice(j, e);
        j = e;
      }
    }
    if (!end && !attrs.has(attr)) attrs.set(attr, decode(value));
  }
}

/** Past the end tag of a raw-text tag whose start tag ends at j, or the end of the input. */
function rawTextEnd(s, j, name) {
  const re = RAW_END.get(name);
  re.lastIndex = j;
  const m = re.exec(s);
  if (!m) return s.length;
  const tag = readTag(s, m.index);
  return tag ? tag.next : s.length;
}

function httpsUrl(v) {
  if (typeof v !== 'string') return null;
  try { const u = new URL(v.trim()); return u.protocol === 'https:' ? u : null; } catch (_) { return null; }
}

/** The attributes kept on an allowed tag, written out; null for a picture GitHub's own hosts do not serve. */
function attrsFor(name, attrs) {
  if (name === 'a') {
    const href = httpsUrl(attrs.get('href'));
    return href ? ` href="${escape(href.href)}"` : '';
  }
  if (name === 'img') {
    const src = httpsUrl(attrs.get('src'));
    const ours = src && (src.hostname === 'github.com' || src.hostname.endsWith('.githubusercontent.com'));
    if (!ours || src.port || src.username || src.password) return null;
    return ` src="${escape(src.href)}"${attrs.has('alt') ? ` alt="${escape(attrs.get('alt'))}"` : ''}`;
  }
  if (name === 'ol') {
    const start = (attrs.get('start') || '').trim();
    return /^-?\d{1,9}$/.test(start) ? ` start="${start}"` : '';
  }
  if (name === 'th' || name === 'td') {
    const align = (attrs.get('align') || '').trim().toLowerCase();
    return align === 'left' || align === 'center' || align === 'right' ? ` align="${align}"` : '';
  }
  return '';
}

/** HTML made only of the allowed tags and attributes, all text escaped; '' for anything that is not a string. */
function cleanHtml(html) {
  if (typeof html !== 'string') return '';
  const s = html;
  let out = '';
  const open = [];            // the allowed tags open, innermost last
  const count = new Map();    // tag -> how many of it are open
  let drop = null;            // { name, depth }: inside a tag whose content goes with it

  const text = (t) => { if (!drop) out += escape(decode(t)); };
  function close(name) {
    if (!count.get(name)) return;   // nothing open to close: the end tag goes
    for (;;) {
      const t = open.pop();
      count.set(t, count.get(t) - 1);
      out += `</${t}>`;
      if (t === name) return;
    }
  }

  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { text(s.slice(i)); break; }
    if (lt > i) text(s.slice(i, lt));
    i = lt;
    const next = s[i + 1];
    if (s.startsWith('<!--', i)) { i = commentEnd(s, i); continue; }
    if (next === '!' || next === '?') { i = skipPast(s, i + 2); continue; }      // a doctype, CDATA, <?…>: as a comment
    if (next === '/' && !isLetter(s[i + 2])) { i = skipPast(s, i + 2); continue; }
    if (next !== '/' && !isLetter(next)) { text('<'); i++; continue; }
    const tag = readTag(s, i);
    if (!tag) break;                // the input ends inside a tag: the tag goes, as in a browser
    i = tag.next;
    const keepsNothing = tag.selfClosing && FOREIGN.has(tag.name);
    if (drop) {
      if (tag.name === drop.name) {
        if (tag.end) { if (--drop.depth === 0) drop = null; } else if (!keepsNothing) drop.depth++;
      } else if (!tag.end && RAW_TEXT.has(tag.name)) i = rawTextEnd(s, i, tag.name);
      continue;
    }
    if (tag.end) { close(tag.name); continue; }
    if (RAW_TEXT.has(tag.name)) { i = rawTextEnd(s, i, tag.name); continue; }
    if (WITH_CONTENT.has(tag.name)) { if (!keepsNothing) drop = { name: tag.name, depth: 1 }; continue; }
    if (tag.name === 'input') {      // a task list's box
      if ((tag.attrs.get('type') || '').trim().toLowerCase() === 'checkbox') out += tag.attrs.has('checked') ? '☑' : '☐';
      continue;
    }
    if (!ALLOWED.has(tag.name)) continue;   // the tag goes; its text stays
    const attrs = attrsFor(tag.name, tag.attrs);
    if (attrs === null) continue;
    out += `<${tag.name}${attrs}>`;
    if (!VOID.has(tag.name)) { open.push(tag.name); count.set(tag.name, (count.get(tag.name) || 0) + 1); }
  }
  while (open.length) out += `</${open.pop()}>`;
  return out;
}

module.exports = { cleanHtml };
