'use strict';
// The icon on the button that opens an item's chat: the one a new chat would open with now (note 224, "The button is an
// icon"). `follow` is for a part's host, `draw` for its pages (`self.chatIcon`, this file's source written into the page);
// a side bar's rows draw theirs by media/rowChat.js. The same file, byte for byte, is in src/ of the root and of each part
// whose pages or side bar have the button.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.chatIcon = api;
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * The icon as the Agents part offers it (its service newChatIcon), for a part's pages: `icon()` is it now, { light,
   * dark }, two pictures as data, or null while that part isn't there or has none to show; `tell` is given each new one,
   * as that part starts too. As it stops `tell` is given nothing: every part stops as the extensions restart, and the
   * open pages keep the icon through that. A side bar, whose button shows only while that part is `there()`, is told by
   * `gone`. `services` is the part's own context's: undefined in a test of the part alone, which never has an icon.
   */
  function follow(services, tell, gone = () => {}) {
    const use = services ? services.use('newChatIcon') : null;
    const icon = () => (use && use.value ? use.value.icon() : null);
    let heard = null;   // Agentic Works ends a part's use, not what the part listens to on the value it uses
    const listen = () => { if (heard) heard.dispose(); heard = use.value ? use.value.onDidChange(tell) : null; };
    if (use) { listen(); use.onDidChange((offered) => { listen(); if (offered) tell(icon()); else gone(); }); }
    return {
      icon,
      there: () => !!(use && use.value),
      dispose() { if (heard) heard.dispose(); heard = null; if (use) use.dispose(); },
    };
  }

  /**
   * Draws the button: the icon's two pictures, of which the page's styles show its theme's; with none, or one that can't
   * be drawn, a pill with words.
   */
  function draw(link, icon) {
    link.classList.toggle('chaticon', !!icon);
    link.classList.toggle('pill', !icon);
    if (!icon) { link.textContent = 'Claude chat'; return; }
    link.replaceChildren(...['light', 'dark'].map((theme) => {
      const img = link.ownerDocument.createElement('img');
      img.className = theme; img.alt = '';
      img.onerror = () => { if (img.parentNode === link) draw(link, null); };   // unless another icon has come since
      img.src = icon[theme];
      return img;
    }));
  }

  return { follow, draw };
});
