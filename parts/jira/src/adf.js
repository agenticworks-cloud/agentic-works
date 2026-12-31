'use strict';
// Atlassian Document Format helpers: a canonical form for comparing documents, the people a document mentions, and a plain-text
// rendering for agents. toText and fromText are lossy by design; normalize and sameAdf are the lossless comparison.
const { filesIn, captionIn, label } = require('./mediaLabel');

const emptyDoc = () => ({ type: 'doc', version: 1, content: [] });

// What the site adds to a text it stores is left out: localIds, what it knows of an account mentioned (its name by then
// too), and that a numbered list starts at 1. So is an empty list, which it may leave out itself.
function normNode(n) {
  if (!n || typeof n !== 'object') return n;
  if (n.type === 'mention') return { type: 'mention', attrs: { id: (n.attrs || {}).id } };
  const out = { ...n };
  if (out.attrs) {
    const { localId, ...rest } = out.attrs;
    if (rest.order === 1) delete rest.order;
    if (Object.keys(rest).length) out.attrs = rest; else delete out.attrs;
  }
  if (out.marks) out.marks = out.marks.map((m) => normNode(m)).sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
  if (out.content) out.content = out.content.map(normNode);
  for (const list of ['marks', 'content']) if (out[list] && !out[list].length) delete out[list];
  if (out.content) out.content = mergeText(out.content);
  return out;
}
// Adjacent plain text nodes with the same (sorted) marks read as one, the way ProseMirror joins them.
const plainText = (n) => n && n.type === 'text' && typeof n.text === 'string' && Object.keys(n).every((k) => k === 'type' || k === 'text' || k === 'marks');
function mergeText(list) {
  const out = [];
  for (const n of list) {
    const prev = out[out.length - 1];
    if (plainText(prev) && plainText(n) && canon(prev.marks) === canon(n.marks)) out[out.length - 1] = { ...prev, text: prev.text + n.text };
    else out.push(n);
  }
  return out;
}
function normalize(adf) {
  const d = normNode(adf || emptyDoc());
  return { ...d, content: d.content || [] };
}
// Canonical JSON: object keys sorted recursively, so key order never matters.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
function sameAdf(a, b) { return canon(normalize(a)) === canon(normalize(b)); }

function mentionsOf(adf) {
  const ids = new Set();
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'mention' && n.attrs && n.attrs.id) ids.add(n.attrs.id);
    (n.content || []).forEach(walk);
  })(adf);
  return [...ids];
}

const kids = (n) => n.content || [];
const indent = (s, pad) => s.split('\n').map((l) => (l ? pad + l : l)).join('\n');

const macro = (a) => `[macro: ${a.extensionKey || ''}]`;
/** Pictures and other files by their names, a line each, and the words under a picture. */
const mediaText = (n) => [...filesIn(n).map(({ name, chip }) => label(name, chip)), inlines(captionIn(n) || {})].filter(Boolean).join('\n');
function inline(n) {
  const a = n.attrs || {};
  switch (n.type) {
    case 'text': {
      const link = (n.marks || []).find((m) => m.type === 'link');
      return link && link.attrs && link.attrs.href ? `${n.text} (${link.attrs.href})` : n.text || '';
    }
    case 'hardBreak': return '\n';
    case 'mention': { const t = String(a.text || ''); return t.startsWith('@') ? t : '@' + t; }
    case 'emoji': return a.text || a.shortName || '';
    case 'date': {
      const d = new Date(Number(a.timestamp));
      return a.timestamp == null || a.timestamp === '' || Number.isNaN(d.getTime()) ? '[date]' : d.toISOString().slice(0, 10);
    }
    case 'status': return a.text || '';
    case 'inlineExtension': return macro(a);
    case 'mediaInline': return mediaText(n);
    default: return `[${n.type}]`;
  }
}
const inlines = (n) => kids(n).map(inline).join('');

function listText(n, marker) {
  return kids(n).map((item, i) => {
    const m = marker(item, i);
    const body = item.type === 'taskItem' ? inlines(item) : kids(item).map(block).join('\n');
    return m + indent(body, ' '.repeat(m.length)).slice(m.length);
  }).join('\n');
}

// A table as a Markdown table (Sean, 2026-12-14: "confluence page, atm, we do not show table?"). Its first row is the
// header line, as Markdown has to have one. A cell is one line: its lines joined by <br>, a | escaped. Markdown has no
// merged cells, so a colspan's or rowspan's text goes in its first cell and the cells it covers stay empty. A table
// with no row that has a cell stays [table].
const cellText = (c) => kids(c).map(block).join('\n').trim().split('\n').map((l) => l.trimEnd()).join('<br>').replace(/\|/g, '\\|');
const spanOf = (v, most) => Math.min(most, Math.max(1, Math.floor(Number(v)) || 1));
function tableText(n) {
  const rows = kids(n).filter((r) => r && r.type === 'tableRow');
  const grid = rows.map(() => []);
  rows.forEach((r, i) => {
    let col = 0;
    for (const c of kids(r)) {
      while (grid[i][col] !== undefined) col++;   // a cell above reaches down into this row
      const a = c.attrs || {};
      const across = spanOf(a.colspan, 1000), down = spanOf(a.rowspan, rows.length - i);
      for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) grid[i + y][col + x] = y || x ? '' : cellText(c);
      col += across;
    }
  });
  const width = Math.max(0, ...grid.map((line) => line.length));
  if (!width) return '[table]';
  const md = (line) => '| ' + Array.from({ length: width }, (_, k) => line[k] || '').join(' | ') + ' |';
  return [md(grid[0]), md(Array(width).fill('---')), ...grid.slice(1).map(md)].join('\n');
}

function block(n) {
  const a = n.attrs || {};
  switch (n.type) {
    case 'paragraph': return inlines(n);
    case 'heading': return '#'.repeat(a.level || 1) + ' ' + inlines(n);
    case 'bulletList': return listText(n, () => '- ');
    case 'orderedList': return listText(n, (_, i) => `${(a.order == null ? 1 : a.order) + i}. `);
    case 'taskList': return listText(n, (item) => ((item.attrs || {}).state === 'DONE' ? '- [x] ' : '- [ ] '));
    case 'codeBlock': return indent(inlines(n), '    ');
    case 'blockquote': return indent(kids(n).map(block).join('\n'), '> ');
    case 'rule': return '---';
    case 'extension': case 'bodiedExtension': return macro(a);
    case 'table': return tableText(n);
    case 'panel': return `[panel: ${kids(n).map(block).join('\n').split('\n')[0]}]`;
    case 'expand': return `[expand: ${a.title || ''}]`;
    case 'mediaSingle': case 'mediaGroup': case 'media': return mediaText(n);
    default: return `[${n.type}]`;
  }
}
function toText(adf) { return adf ? kids(adf).map(block).join('\n\n') : ''; }

const nameless = (n) => (n.type === 'media' || n.type === 'mediaInline') && !!(n.attrs || {}).id && !filesIn(n)[0].name;
/** Whether a text has a picture, or another file, by its id alone. */
const hasNamelessFile = (adf) => !!adf && (nameless(adf) || kids(adf).some(hasNamelessFile));
/** The text with a name for each such file that `names` has one of, by its id. */
function withFileNames(adf, names) {
  if (!adf || !names) return adf;
  const alt = nameless(adf) && names.get(adf.attrs.id);
  return { ...adf, ...(alt && { attrs: { ...adf.attrs, alt } }), ...(adf.content && { content: adf.content.map((n) => withFileNames(n, names)) }) };
}

function fromText(text) {
  const paras = String(text || '').split(/\n\s*\n/).map((p) => p.replace(/^\n+|\n+$/g, '')).filter((p) => p.trim());
  return {
    type: 'doc', version: 1,
    content: paras.map((p) => ({
      type: 'paragraph',
      content: p.split('\n').flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line }] : [])]),
    })),
  };
}

module.exports = { normalize, sameAdf, mentionsOf, toText, hasNamelessFile, withFileNames, fromText };
