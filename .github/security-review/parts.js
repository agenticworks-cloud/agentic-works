'use strict';
// The PR cut into parts for the model: text in tags that carry the caller's nonce, so nothing in the PR can close one;
// split at line boundaries; a line too long for a part is split into pieces that overlap, each under the same number.

const OVERLAP = 2000;

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const lone = (s, i) => { const c = s.charCodeAt(i); return c >= 0xdc00 && c <= 0xdfff; }; // a low surrogate

/** `text` in pieces of at most `size` characters, each starting `overlap` characters before the last one's end. */
function pieces(text, size) {
  if (text.length <= size) return [text];
  const overlap = Math.min(OVERLAP, Math.floor(size / 2));
  const out = [];
  let start = 0;
  for (;;) {
    let end = Math.min(text.length, start + size);
    if (end < text.length && lone(text, end)) end -= 1; // never cut a surrogate pair
    if (end <= start) end = Math.min(text.length, start + 2);
    out.push(text.slice(start, end));
    if (end >= text.length) return out;
    let next = end - overlap;
    if (lone(text, next)) next -= 1;
    start = next > start ? next : end;
  }
}

function buildParts(material, { nonce, maxChars = 450000, maxImages = 20, maxImageBytes = 15 * 1024 * 1024 } = {}) {
  if (typeof nonce !== 'string' || nonce === '') throw new Error('buildParts needs a nonce');
  const parts = [];
  let cur = null;
  const fresh = () => { cur = { blocks: [], chars: 0, images: 0, bytes: 0 }; parts.push(cur); };
  const tag = (attrs) => `<pr-${nonce} ${attrs}>`;
  const closeTag = `</pr-${nonce}>`;

  /** One section: its lines (`[prefix, text]`) between an open and a close tag, reopened in each next part. */
  function section(attrs, lines) {
    const head = tag(attrs);
    const base = head.length + closeTag.length + 2; // the tag lines' newlines, for a section with one line
    let held = null; // the lines of this section in the current part
    let size = 0;
    const flush = () => {
      if (!held) return;
      const text = [head, ...held, closeTag].join('\n');
      cur.blocks.push({ type: 'text', text });
      cur.chars += text.length;
      held = null;
    };
    for (const [prefix, text] of lines) {
      const room = Math.max(1, maxChars - base - prefix.length);
      for (const piece of pieces(text, room)) {
        const line = prefix + piece;
        if (held && cur.chars + size + line.length + 1 > maxChars) { flush(); fresh(); }
        if (!held) {
          if (!cur) fresh();
          else if (cur.chars > 0 && cur.chars + base + line.length > maxChars) fresh();
          held = [];
          size = head.length + closeTag.length + 1;
        }
        held.push(line);
        size += line.length + 1;
      }
    }
    if (!held) { // a section with no lines still shows its tags
      if (!cur) fresh();
      else if (cur.chars + base - 1 > maxChars && cur.chars > 0) fresh();
      held = [];
    }
    flush();
  }

  const plain = (s) => String(s == null ? '' : s).split(/\r?\n/).map((t) => ['', t]);
  const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ');
  const person = (p) => `${oneLine(p && p.name)} <${oneLine(p && p.email)}>`;

  const pr = material.pr || {};
  const scope = material.scope || 'pr';   // a tree or a run of merges has no PR: no title, branch or description
  if (scope === 'pr') {
    section('kind="title"', plain(pr.title));
    section('kind="branch"', [['', oneLine(pr.branch)]]);
    section('kind="description"', pr.body ? plain(pr.body) : []);
  }
  for (const c of material.commits || []) {
    section(`kind="commit" commit="${c.short}"`, [   // a merge into main has its title alone: no author, no committer
      ...(c.author ? [['', `author: ${person(c.author)}`], ['', `committer: ${person(c.committer)}`]] : []),
      ['', 'message:'], ...plain(c.message),
    ]);
  }
  section('kind="paths"', (material.paths || []).map((p) => ['', JSON.stringify(p)]));

  /** Group sorted lines into one section per (commit, path). */
  const files = (list, extra) => {
    let group = null;
    const emit = () => { if (group) section(group.attrs, group.rows); group = null; };
    for (const l of list) {
      const attrs = `kind="file" path=${JSON.stringify(l.path)}${extra(l)}`;
      if (!group || group.attrs !== attrs) { emit(); group = { attrs, rows: [] }; }
      group.rows.push([`${l.line}| `, String(l.text)]);
    }
    emit();
  };
  const all = material.lines || [];
  const order = (material.commits || []).map((c) => c.short);
  const rank = (c) => { const i = order.indexOf(c); return i < 0 ? order.length : i; };
  const cmp = (a, b) => byText(a.path, b.path) || a.line - b.line;
  files(all.filter((l) => l.commit == null).sort(cmp), () => '');
  files(all.filter((l) => l.commit != null).sort((a, b) => rank(a.commit) - rank(b.commit) ||
    byText(a.commit, b.commit) || cmp(a, b)), (l) =>   // a merge's lines are what it adds, not what a later commit removed
    ` commit="${l.commit}"${scope === 'merges' ? '' : ' state="removed-later"'}`);

  for (const img of material.images || []) {
    const text = tag(`kind="image" path=${JSON.stringify(img.path)}${img.commit ? ` commit="${img.commit}"` : ''}`);
    const open = text, tail = closeTag;
    if (!cur) fresh();
    const need = open.length + tail.length + 2;
    if (cur.images > 0 && (cur.images + 1 > maxImages || cur.bytes + img.data.length > maxImageBytes)) fresh();
    else if (cur.chars > 0 && cur.chars + need > maxChars) fresh();
    cur.blocks.push({ type: 'text', text: open });
    cur.blocks.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType,
      data: Buffer.from(img.data).toString('base64') } });
    cur.blocks.push({ type: 'text', text: tail });
    cur.chars += open.length + tail.length;
    cur.images += 1;
    cur.bytes += img.data.length;
  }
  return parts.filter((p) => p.blocks.length).map(({ blocks, chars }) => ({ blocks, chars }));
}

module.exports = { buildParts };
