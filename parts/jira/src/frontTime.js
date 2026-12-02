'use strict';
// The time line of a "current" copy: when its item was brought to the front, as the last of its leading '#' lines, so an
// agent can tell which of several copies is the newest (design 113). One file, copied byte for byte into the Jira, Repos
// and Teams parts.
const PREFIX = '# Brought to the front: ';

/** The line for a time: ISO 8601, UTC, to the second. @param at ms since the epoch, or a Date */
function timeLine(at) { return PREFIX + new Date(at).toISOString().replace(/\.\d+Z$/, 'Z'); }

/** The number of leading lines that start with '#'. */
function headerCount(lines) { let n = 0; while (n < lines.length && lines[n].startsWith('#')) n++; return n; }

/** The time line among the text's leading '#' lines, whole; null when there is none. */
function timeLineOf(text) {
  const lines = String(text).split('\n');
  return lines.slice(0, headerCount(lines)).find((l) => l.startsWith(PREFIX)) || null;
}

/** The text with any time line taken out of its leading '#' lines, then `line`, when given, after the last of them. */
function withTime(text, line) {
  const lines = String(text).split('\n');
  const n = headerCount(lines);
  const head = lines.slice(0, n).filter((l) => !l.startsWith(PREFIX));
  if (line) head.push(line);
  return [...head, ...lines.slice(n)].join('\n');
}

module.exports = { timeLine, timeLineOf, withTime, PREFIX };
