'use strict';
// What a click that opens an item's Claude chat has to say (note 224): beside the button on a page of a repo's tab
// (repoPanel.js), and under a PR's row in the side bar (waiting.js).

const LOOKING_MS = 500;   // ← how long such a click goes unanswered before it is said that the chat is being looked for
const LOOKING = 'Looking for its chat…';

/**
 * What came of the click, `r` as the Agents part answers it, that the screen doesn't show: where the chat is, or that it
 * was in front already; else ''. In the words of the other parts.
 */
function chatWords(r) {
  const where = typeof r.window === 'string' && r.window ? `the ${r.window} window` : 'another window';
  if (r.result === 'none') return "Couldn't open its chat; see the Agents output.";
  if (r.result === 'elsewhere') return `Its chat is open in ${where}.`;
  if (r.result === 'pending') return `Its chat is being opened in ${where}.`;
  return typeof r.inFront === 'string' ? `Its chat is "${r.inFront}", already in front.` : '';
}

module.exports = { LOOKING_MS, LOOKING, chatWords };
