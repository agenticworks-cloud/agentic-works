'use strict';

const { StringDecoder } = require('string_decoder');

/**
 * Lines from a stream's chunks. A chunk is decoded as UTF-8, a character split between two chunks coming out whole, and
 * only its own text is looked through for line ends, so a long line in many chunks costs no more than its length. One
 * \r before a \n is dropped.
 * @returns {{ push: (chunk: Buffer|string) => string[], end: () => string|null }}  push: the lines the chunk ends;
 *   end: the line left when the stream ends, or null for none
 */
function splitLines() {
  const decoder = new StringDecoder('utf8');
  let head = [];   // the pieces of a line begun and not yet ended
  return {
    push(chunk) {
      const text = decoder.write(chunk), lines = [];
      let from = 0;
      for (let nl = text.indexOf('\n'); nl !== -1; nl = text.indexOf('\n', from)) {
        head.push(text.slice(from, nl));
        const line = head.join('');
        head = [];
        lines.push(line.endsWith('\r') ? line.slice(0, -1) : line);
        from = nl + 1;
      }
      if (from < text.length) head.push(text.slice(from));
      return lines;
    },
    end() {
      head.push(decoder.end());
      const line = head.join('');
      head = [];
      return line === '' ? null : line;
    },
  };
}

module.exports = { splitLines };
