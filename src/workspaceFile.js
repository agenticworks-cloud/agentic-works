'use strict';
// The workspace file that a company's window is on (docs/notes/151-window.one-for-every-repository.md): where it is, what
// a new one says, what one holds, and folders put into one with everything else as it was. VS Code writes these files,
// and people do: JSON with comments and with commas at the end. Nothing here knows of a window or of VS Code's API.
const fs = require('node:fs');
const path = require('node:path');

/**
 * The workspace file of a folder: in its .agents, with the folder's name. That is a folder in which Codex lets no chat
 * write, also one that may change everything else there: with this file a chat could put a folder into the window, or a
 * setting.
 */
const fileFor = (folder) => path.join(folder, '.agents', `${path.basename(folder)}.code-workspace`);

const entry = (p) => `{ "path": ${JSON.stringify(p)} }`;

/** What a new file says: whose window it is, the folder it is for, and then `others`, folders by their full paths. */
const newText = (title, others = []) => `// The window of ${title.replace(/\s+/g, ' ')}: VS Code keeps here which folders are open in it.
{
  "folders": [
    ${['..', ...others].map(entry).join(',\n    ')}
  ]
}
`;

/** The words and marks of JSON with comments, each { at, end, text }, without its blanks and comments. */
function tokensOf(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/[\s\uFEFF]/.test(c)) { i++; continue; }
    if (text.startsWith('//', i)) { const n = text.indexOf('\n', i); i = n < 0 ? text.length : n; continue; }
    if (text.startsWith('/*', i)) { const n = text.indexOf('*/', i + 2); i = n < 0 ? text.length : n + 2; continue; }
    let j = i + 1;
    if (c === '"') {
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      j++;
    } else if (!/[{}[\],:]/.test(c)) {
      while (j < text.length && !/[\s{}[\],:"/]/.test(text[j])) j++;
    }
    out.push({ at: i, end: j, text: text.slice(i, j) });
    i = j;
  }
  return out;
}

// a comma before a bracket that closes says nothing
const parse = (tokens) => JSON.parse(tokens.filter((t, i) => !(t.text === ',' && tokens[i + 1] && /^[}\]]$/.test(tokens[i + 1].text))).map((t) => t.text).join(' '));

/**
 * What a workspace file holds: { text, folders, more }. folders: each by its full path, in order, with null for one that
 * is no path on this computer; null altogether when the file can't be read as a workspace's. more: the other things in
 * it, such as settings. null when there is no file, nor a link that leads to none.
 */
function read(file) {
  let text = null;
  try {
    text = fs.readFileSync(file, 'utf8');
    const { folders, ...more } = parse(tokensOf(text));
    return { text, folders: folders.map((f) => (f && typeof f.path === 'string' ? path.resolve(path.dirname(file), f.path) : null)), more };
  } catch (e) {   // what isn't laid out so throws as well
    return e.code === 'ENOENT' && !fs.lstatSync(file, { throwIfNoEntry: false }) ? null : { text, folders: null, more: {} };
  }
}

/** The text of a workspace file that read() could read, with `paths` after its other folders and all else as it was. */
function withFolders(text, paths) {
  if (!paths.length) return text;
  const tokens = tokensOf(text);
  let depth = 0, open = -1, close = -1;   // of the file's own list; of two, the last, as VS Code takes it
  tokens.forEach((t, i) => {
    if (/^[}\]]$/.test(t.text)) {
      depth--;
      if (depth === 1 && close < open) close = i;
    }
    if (depth === 1 && t.text === '[' && JSON.parse(tokens[i - 2].text) === 'folders') open = i;
    if (/^[{[]$/.test(t.text)) depth++;
  });
  const first = tokens[open + 1], last = tokens[close - 1], end = tokens[close].at;
  if (open + 1 === close) return `${text.slice(0, last.end)}${paths.map(entry).join(', ')}${text.slice(last.end)}`;
  // a line of its own for each, in from the edge as the first is, when that has one; always after a comment to the line's end
  const between = text.slice(last.end, end), kept = between.trimEnd(), lineStart = text.lastIndexOf('\n', first.at) + 1;
  const ownLine = text.slice(lineStart, first.at).trim() === '';
  const line = text.includes('\r\n') ? '\r\n' : '\n';
  const gap = ownLine ? line + text.slice(lineStart, first.at) : kept.includes('//') ? `${line}  ` : ' ';
  return `${text.slice(0, last.end)}${last.text === ',' ? '' : ','}${kept}${gap}${paths.map(entry).join(`,${gap}`)}${between.slice(kept.length)}${text.slice(end)}`;
}

/** Writes a file whole: whoever reads it meanwhile, VS Code for one, gets the old text or the new. Throws if it can't, or
 *  may not. */
function replace(file, text) {
  let to = file, mode = null;
  try {
    to = fs.realpathSync(file);
    mode = fs.statSync(to).mode & 0o777;
  } catch (e) { /* a new file */ }
  if (mode !== null) fs.accessSync(to, fs.constants.W_OK);   // the folder's rights alone would let it be replaced
  const tmp = path.join(path.dirname(to), `.${path.basename(to)}.${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmp, text);
    if (mode !== null) fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, to);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

module.exports = { fileFor, newText, read, withFolders, replace };
