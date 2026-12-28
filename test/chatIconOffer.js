'use strict';
// For the tests of the button that opens an item's chat (note 224, "The button is an icon"), the root's and those of the
// parts whose pages have it: what the Agents part offers as newChatIcon (parts/agents/src/newChatIcon.js), made up.

/** Two icons as the Agents part gives them: one drawing for every theme, and one with a drawing for each. */
const SPLASH = { light: 'data:image/svg+xml;base64,AAAA', dark: 'data:image/svg+xml;base64,AAAA' };
const CUBE = { light: 'data:image/svg+xml;base64,BBBB', dark: 'data:image/svg+xml;base64,DDDD' };

/** What is offered, `value`, with `icon`; those who listen to it; and `change(next)`, another icon from now on. */
function offering(icon) {
  const listening = new Set();
  return {
    listening,
    value: { icon: () => icon, onDidChange: (fn) => { listening.add(fn); return { dispose: () => listening.delete(fn) }; } },
    change(next) { icon = next; for (const fn of [...listening]) fn(next); },
  };
}

module.exports = { SPLASH, CUBE, offering };
