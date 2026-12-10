'use strict';
// A message body as Graph gives it in its text form, read into text and links. In that form a link is `text<url>`, and
// a link with no text of its own is a bare `<url>`, so its text is the url. The text of a link is the run of
// characters just before the `<`, up to a space. Anything else, even a `<` that starts no link, is text.
// A picture is its address in square brackets: `[https://…]`, `[http://…]`, or `[cid:…]` for one sent with the email.
// Those addresses are left out (a sender's logo; a tracking pixel, which counts an open when a mail program loads it).
// A picture alone on its line goes with its line, and a picture that is a link, `[…] <url>`, leaves its link, named
// Picture. Other text in brackets, such as an alert's `[FIRING:1]` or a picture's own words, stays.

// a scheme, a colon, and no space or angle bracket: "<b>" and "a < b" are not links
const ADDRESS = String.raw`[a-z][a-z0-9+.-]*:[^<>\s]+`;
const LINK = new RegExp(`<(${ADDRESS})>`, 'gi');
const PICTURE = String.raw`\[(?:https?://|cid:)[^\s<>[\]]+\]`;
// no group in LINKED_PICTURE: withoutPictures is handed the match's offset second
const LINKED_PICTURE = new RegExp(String.raw`${PICTURE}[ \t]*(?=<${ADDRESS}>)`, 'gi');
const PICTURE_LINE = new RegExp(String.raw`^[ \t]*${PICTURE}[ \t]*(?:\r?\n|$)`, 'gim');
const ANY_PICTURE = new RegExp(String.raw`${PICTURE}[ \t]*`, 'gi');

/** The text without its pictures' addresses; a picture that is a link leaves its link, named Picture. */
function withoutPictures(body) {
  // "Picture" is a link's text only from the start of a run (segments), so it is set apart from text just before it
  return body.replace(LINKED_PICTURE, (m, at) => (at > 0 && !/\s/.test(body[at - 1]) ? ' ' : '') + 'Picture')
    .replace(PICTURE_LINE, '').replace(ANY_PICTURE, '');
}

/** @returns Array<string | { text, url }>; whether a url may be opened is for the page and the host to say. */
function segments(text) {
  const body = withoutPictures(typeof text === 'string' ? text : '');
  const out = [];
  let from = 0;
  for (const m of body.matchAll(LINK)) {
    // the link's text, found backwards from the "<": a scan of the whole run before it for every "<" would be slow on a long run
    let start = m.index;
    while (start > from && !/\s/.test(body[start - 1])) start--;
    if (start > from) out.push(body.slice(from, start));
    out.push({ text: start < m.index ? body.slice(start, m.index) : m[1], url: m[1] });
    from = m.index + m[0].length;
  }
  if (from < body.length) out.push(body.slice(from));
  return out;
}

module.exports = { segments };
