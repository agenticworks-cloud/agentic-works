'use strict';
// The icon a new chat would open with now, as this part offers it to the others (its service newChatIcon) for the button
// that opens an item's chat (note 224, "The button is an icon"): two pictures as data, as another part's page can't load
// this one's files.
const fs = require('fs');
const path = require('path');

const TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png' };

/**
 * `files(groups)` names the icon's files now, { light, dark }, or null for none; `log` writes a line of the output.
 * `service` is what is offered: `icon()`, the icon now, { light, dark } as data addresses or null; and
 * `onDidChange(fn)`, told each new one. `look(groups)`: something it goes by may have changed.
 */
function createNewChatIcon({ files, log }) {
  const listeners = new Set(), read = new Map();   // file -> { at, data }, as last read
  let icon = null;

  /** A file as a data address; null for one that can't be shown, which is tried at each look and said once in the output. */
  function picture(file) {
    let at = 0;
    try { at = fs.statSync(file).mtimeMs; } catch (_) { /* not there */ }
    const was = read.get(file);
    if (was && was.data && (was.at === at || !at)) return was.data;   // gone, as an extension's old folder goes once it is updated: as it was
    let data = null;
    try {
      const type = TYPES[path.extname(file).toLowerCase()];
      if (!type) throw new Error('neither an .svg nor a .png');
      data = `data:${type};base64,${fs.readFileSync(file, 'base64')}`;
    } catch (e) { if (!was || was.data) log(`the icon of a new chat can't be shown: ${file}: ${e.code || e.message}`); }
    read.set(file, { at, data });
    return data;
  }

  function now(groups) {
    const f = files(groups), light = f && picture(f.light), dark = f && picture(f.dark);
    const next = light && dark ? { light, dark } : null;
    if (next && icon ? next.light === icon.light && next.dark === icon.dark : next === icon) return icon;
    icon = next;
    for (const fn of [...listeners]) {
      try { fn(icon); } catch (e) { log(`the icon of a new chat: one told of it failed: ${(e && e.message) || e}`); }
    }
    return icon;
  }

  return {
    look(groups) { if (listeners.size) now(groups); },
    service: {
      icon: () => now(),
      onDidChange(fn) { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
    },
  };
}

module.exports = { createNewChatIcon };
