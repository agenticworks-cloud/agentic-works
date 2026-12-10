'use strict';
// The PRIVATE_WORDS secret: one word or /regular expression/flags per line. Nothing here reports which word matched.

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** An edge that makes a word whole: a Latin, Greek or Cyrillic letter, a digit or `_`. */
const WHOLE = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_]/u;
const NEAR = '[\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}\\p{N}\\p{M}_]';
const BEFORE = `(?<!${NEAR})`;
const AFTER = `(?!${NEAR})`;

/**
 * A plain word's matcher, in any case, the word in NFC. An edge that makes a word whole may not touch another Latin,
 * Greek or Cyrillic letter, digit, mark or `_`; a letter of another script beside it (Hangul, which takes its
 * particles joined on) doesn't count, and any other edge (punctuation, a symbol) gets no boundary, so it matches
 * inside longer text.
 */
function wordMatcher(line) {
  const word = line.normalize('NFC');
  const chars = Array.from(word);
  const before = WHOLE.test(chars[0]) ? BEFORE : '';
  const after = WHOLE.test(chars[chars.length - 1]) ? AFTER : '';
  return new RegExp(`${before}${esc(word)}${after}`, 'iu');
}

/** @returns {{ matchers: RegExp[], badLines: number[] }} badLines are 1-based numbers, never the line's text. */
function parseWords(text) {
  const matchers = []; const badLines = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    try {
      if (line.startsWith('/')) {
        const end = line.lastIndexOf('/'); const flags = line.slice(end + 1);
        if (end < 2 || !/^[dgimsuvy]*$/.test(flags)) throw new Error('shape');
        const m = new RegExp(line.slice(1, end), flags.replace(/[gy]/g, ''));
        if (m.test('')) throw new Error('empty');
        matchers.push(m);
      } else matchers.push(wordMatcher(line));
    } catch { badLines.push(i + 1); }
  });
  return { matchers, badLines };
}

const nfc = (t) => (/^[\x00-\x7f]*$/.test(t) ? t : t.normalize('NFC')); // an ASCII text is its own NFC form

/** A text in each of its forms that differ: as given, without one trailing CR (a CRLF file's line), and in NFC. */
function forms(text) {
  const given = String(text);
  const out = new Set([given, given.replace(/\r$/, '')]);
  for (const t of [...out]) out.add(nfc(t));
  return [...out];
}

const hasWord = (matchers, text) => {
  const all = forms(text);
  return matchers.some((m) => all.some((t) => m.test(t)));
};

/** 1-based numbers of the lines of text that any matcher matches, each line tested in its forms, as hasWord does. */
function wordLines(matchers, text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((line, i) => { if (hasWord(matchers, line)) out.push(i + 1); });
  return out;
}

module.exports = { parseWords, wordLines, hasWord };
