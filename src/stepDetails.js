'use strict';
// The Get started page's step details: the longer text shown beside the steps, or in the open one in a narrow window
// (src/getStartedPage.js), one markdown file per step in media/getstarted/, rendered here in the extension host and sent
// in the page's state. The gateway
// step has two: the company's gateway alone (claude-company-gateway.md), or every way Claude can run
// (claude-every-way.md); the page shows the first while a company gateway is named, as its controls do. The company's
// tools share one, tools.md, each tool's step with the paragraphs that are true of it ({{if ...}}, paragraphsFor).
//
// Not VS Code's markdown.api.render: it works from an extension, but its HTML isn't sanitized (raw HTML passes
// through, and other extensions' markdown-it plugins run in it), it needs the built-in Markdown extension enabled, and
// the offline tests can't run it. This renderer knows only what the texts use: headings, paragraphs, lists, bold,
// inline code and links. Every character of the text is HTML-escaped, and a link is kept only when it is https (any
// other is left as its text); VS Code opens a click on one itself (2026-12-05: the host opened it too, so twice).
//
// The company file's words go in through {{gateway}} (the gateway's name), {{title}} (its title), {{skillPack}} (the
// pack new chats get), {{signIn}} (its sign-in profile's name, note 821), {{tool}} (a tool's name) and {{button}} (the
// one that signs that tool in). They come from a user-owned file, so each is held out of the markdown as a marker while
// the markup is made, then put back HTML-escaped: it is never read as markdown or as HTML, and a link whose address
// holds one is left as its text.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'media', 'getstarted');
const COMPANY_GATEWAY = 'claude-company-gateway';
const EVERY_WAY = 'claude-every-way';
// a word the company file doesn't give: what the sentence then says instead
const DEFAULT_WORDS = { gateway: 'the gateway', title: 'your company', skillPack: 'Trivialpowers',
  signIn: "your company's Claude profile", tool: 'This tool', button: 'Connect' };
// a marker for a placeholder: private-use characters, taken out of the texts and the values first
const OPEN = '', CLOSE = '';
const MARKERS = /[]/g;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** The URL, normalised, if it is an https one; else ''. */
function httpsUrl(u) {
  if (typeof u !== 'string' || !u) return '';
  try {
    const url = new URL(u);
    return url.protocol === 'https:' ? url.href : '';
  } catch (_) {
    return '';
  }
}

// ---- inline: code spans, links ([text](url) and <https://...>), bold; everything else escaped
const INLINE = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|<(https:\/\/[^>\s]+)>|\*\*(.+?)\*\*/g;
function inline(text, inLink = false) {
  let out = '', at = 0;
  for (const m of text.matchAll(INLINE)) {
    out += escapeHtml(text.slice(at, m.index));
    at = m.index + m[0].length;
    const [, code, linkText, linkUrl, auto, bold] = m;
    if (code !== undefined) out += `<code>${escapeHtml(code)}</code>`;
    else if (bold !== undefined) out += `<strong>${inline(bold, inLink)}</strong>`;
    else {
      const label = auto !== undefined ? escapeHtml(auto) : inline(linkText, true);
      const url = auto !== undefined ? auto : linkUrl;
      const href = inLink || url.includes(OPEN) ? '' : httpsUrl(url);   // a placeholder in an address: no link
      out += href ? `<a href="${escapeHtml(href)}">${label}</a>` : label;
    }
  }
  return out + escapeHtml(text.slice(at));
}

// ---- blocks: # headings (one level below the details' own heading), - or 1. lists (a line indented under an item
// carries it on), paragraphs (lines run together until a blank line)
function render(markdown) {
  const html = [];
  let para = [], list = null;   // list: { tag, items: [lines] }
  const endPara = () => { if (para.length) html.push(`<p>${inline(para.join(' '))}</p>`); para = []; };
  const endList = () => {
    if (list) html.push(`<${list.tag}>${list.items.map((l) => `<li>${inline(l.join(' '))}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  for (const raw of String(markdown).split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { endPara(); endList(); continue; }
    if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      endPara(); endList();
      const h = m[1].length + 2;
      html.push(`<h${h}>${inline(m[2].trim())}</h${h}>`);
    } else if ((m = /^\s{0,3}([-*]|\d+\.)\s+(.*)$/.exec(line))) {
      endPara();
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
      if (list && list.tag !== tag) endList();
      if (!list) list = { tag, items: [] };
      list.items.push([m[2].trim()]);
    } else if (list && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1].push(line.trim());
    } else {
      endList();
      para.push(line.trim());
    }
  }
  endPara(); endList();
  return html.join('\n');
}

/**
 * The markdown rendered, with {{gateway}}, {{title}}, {{skillPack}}, {{signIn}}, {{tool}} and {{button}} put in from
 * `words`, escaped. Other {{…}} stay as text.
 */
function renderDetails(markdown, words = {}) {
  const values = [];
  const held = String(markdown).replace(MARKERS, '').replace(/\{\{(gateway|title|skillPack|signIn|tool|button)\}\}/g, (_, k) => {
    const given = typeof words[k] === 'string' ? words[k].replace(MARKERS, '').replace(/\s+/g, ' ').trim() : '';
    values.push(given || DEFAULT_WORDS[k]);
    return `${OPEN}${values.length - 1}${CLOSE}`;
  });
  return render(held).replace(/(\d+)/g, (_, i) => escapeHtml(values[Number(i)]));
}

/** The details file of a step: the gateway step's depends on whether a company gateway is named. */
function detailsFile(id, { companyGateway = false } = {}) {
  if (id === 'claude') return companyGateway ? COMPANY_GATEWAY : EVERY_WAY;
  return id;
}

const texts = new Map();   // file → its markdown ('' when missing): the files ship with Agentic Works and don't change
function readText(file) {
  if (!texts.has(file)) {
    let text = '';
    try { text = fs.readFileSync(path.join(DIR, `${file}.md`), 'utf8'); } catch (_) { /* no details: the page shows none */ }
    texts.set(file, text);
  }
  return texts.get(file);
}

/** A details text without the paragraphs that begin {{if X}} for an X not in `when`; the others lose only that mark. */
function paragraphsFor(text, when) {
  return String(text).split(/\n\s*\n/).map((p) => {
    const m = /^\{\{if (\w+)\}\} /.exec(p);
    if (!m) return p;
    return when.includes(m[1]) ? p.slice(m[0].length) : '';
  }).filter(Boolean).join('\n\n');
}

/**
 * A step's details as HTML ('' when it has no file). `words`: { gateway, title, skillPack, signIn, tool, button } from
 * the company file; `when`: what is true of the step, for the text's {{if ...}} paragraphs; `note`: the company file's
 * own text for this step, put first, whole, and rendered by the same rules (escaped, https links only).
 */
function stepDetails(id, { companyGateway = false, words = {}, when = [], note = '' } = {}) {
  const text = /^[a-zA-Z-]+$/.test(id) ? readText(detailsFile(id, { companyGateway })) : '';
  if (!text) return '';
  const own = typeof note === 'string' && note.trim() ? renderDetails(note, words) + '\n' : '';
  return own + renderDetails(paragraphsFor(text, when), words);
}

module.exports = { stepDetails, renderDetails, paragraphsFor, detailsFile, httpsUrl, escapeHtml, DETAILS_DIR: DIR };
