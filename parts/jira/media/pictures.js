'use strict';
// The pictures in the texts of a ticket's or a page's tab (note 410, "Pictures"). ticketEditor.js gives each file of a text
// here, to be drawn: as a label, [image: its name], or, where it may be a picture, as an empty one of its size, and the host
// is asked for it as that comes into view. What turns out to be none the tab can show is a label again. Loaded after
// ticketEditor.js, before ticket.js or page.js (the Confluence page).
(function () {
  const { isOther, label } = self.mediaLabel;
  const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]*$/;   // as the host makes them (src/pictures.js)
  const px = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const blank = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`)}`;
  /** What a file is asked for by: the host's answer comes with it. The id alone doesn't do: all whose file the site didn't know
   *  have the same one, and of a link to a file only its name is asked for. */
  const keyOf = ({ attrs: { id, alt, collection }, chip }) => JSON.stringify([id, alt, collection, chip]);

  /** Gives `img` the size the text has for the file `attrs` in `node`: in pixels, or a share of the text's own width, and
   *  then no more than the file has. In a row of files, and in a line, it is the stylesheet's. */
  function fit(img, node, attrs) {
    const w = px(attrs.width), h = px(attrs.height), { width, widthType } = node.attrs || {}, given = px(width);
    if (w && h) { img.width = w; img.height = h; }
    if (node.type !== 'mediaSingle') return;
    if (given && widthType !== 'pixel') { img.style.width = `${Math.min(width, 100)}%`; if (w) img.style.maxWidth = `${w}px`; } else if (given || w) img.style.width = `${given || w}px`;
  }

  /** @param post(message)  to the host */
  self.createPictures = (post) => {
    // by the element each is drawn in: { attrs, name, chip } (mediaLabel.js), the node it is in, whether it is in view, and
    // whether it rests: it was answered while in view, and if that failed, it isn't asked for again before it has been out
    const files = new WeakMap();
    const got = new Map();         // what the host answered, by keyOf: { uri, name, again }
    const asked = new Set();       // the keys it hasn't answered yet
    let on = false;                // whether this sign-in can read them

    const answerOf = (file) => got.get(keyOf(file)) || {};
    const nameOf = (file) => answerOf(file).name || file.name;
    const all = () => [...document.querySelectorAll('.jay-file')].filter((el) => files.has(el));
    const onSite = ({ attrs }) => typeof attrs.id === 'string';   // one on another web site has an address, and no id
    /** Whether the host is to be asked for it: not for a link to a file that has its name, and not while it rests. */
    function wanted(file) {
      const answer = answerOf(file);
      return on && onSite(file) && !(file.chip && file.name) && !file.rests && (answer.uri === undefined || answer.again);
    }

    /** What stands for a file: its picture, an empty one in its place until it is there, or its label. */
    function draw(el) {
      const file = files.get(el), { attrs, node } = file, name = nameOf(file), { uri } = answerOf(file);
      const w = px(attrs.width), h = px(attrs.height), waits = wanted(file) && !isOther(name, file.chip) && w && h;
      el.className = `jay-file tag${uri || waits ? ' pic' : ''}${waits ? ' waiting' : ''}`;   // tag: a ticket's key in a label is no link (jiraLinks.js)
      if (uri || waits) {
        const img = document.createElement('img');
        fit(img, node, attrs);
        img.alt = img.title = name;
        img.draggable = false;   // in an editor its block is what is dragged
        if (uri) {
          img.addEventListener('click', () => { if (!el.closest('.ProseMirror')) el.classList.toggle('full'); });
          img.addEventListener('error', () => answer({ key: keyOf(file), name }));   // as when the host has none
        }
        img.src = uri || blank(w, h);
        el.replaceChildren(img);
      } else el.textContent = label(name, file.chip);
      // the box around it, and the button to the site, are for a label (ticket.css)
      const atom = el.closest('.jay-atom');
      atom.classList.toggle('drawn', [...atom.querySelectorAll('.jay-file')].every((f) => f.classList.contains('pic')));
    }

    function ask(el) {
      const file = files.get(el), { id, alt, collection } = file.attrs, key = keyOf(file);
      if (!wanted(file)) return;
      draw(el);   // had it failed before, with its place kept again
      if (asked.has(key)) return;
      asked.add(key);
      post({ type: 'picture', key, id, name: alt, collection, nameOnly: file.chip });
    }
    const io = typeof IntersectionObserver === 'function' && new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!target.isConnected) { io.unobserve(target); continue; }
        const file = files.get(target);
        file.inView = isIntersecting;
        if (isIntersecting) ask(target); else file.rests = false;
      }
    }, { root: document, rootMargin: '200px' });   // with no root, a page inside VS Code's has no margin
    /** Has it asked for as it comes into view; watched anew, as only then a browser says that it is there already. */
    function watch(el) {
      if (!wanted(files.get(el))) return;
      if (!io) { ask(el); return; }
      io.unobserve(el); io.observe(el);
    }

    /** The host's answer, drawn wherever the file is. */
    function answer({ key, uri, name, again }) {
      asked.delete(key);
      got.set(key, { uri: DATA_IMAGE.test(uri) ? uri : null, name, again });
      for (const el of all()) {
        const file = files.get(el);
        if (keyOf(file) !== key) continue;
        file.rests = !io || file.inView;
        draw(el);
        if (io && !again) io.unobserve(el);
      }
    }
    /** Whether this sign-in can read the pictures: until it can, there are labels alone. */
    function allow(can) {
      if (can === on) return;
      on = can;
      for (const el of all()) { files.get(el).rests = false; draw(el); watch(el); }
    }

    return {
      /** Draws a file of the ADF node `node` in `el`, which is in the node's element already. */
      add(el, file, node) { files.set(el, { ...file, node }); draw(el); watch(el); },
      answer, allow,
      /** Before the texts are drawn anew: a file that was no picture may be one by now. */
      renew(can) {
        for (const [key, { uri }] of got) if (!uri) got.delete(key);
        allow(can);
      },
      /** Whether there is a picture this sign-in can't read. A link to one is none: it stays a label with any sign-in. */
      missing: () => !on && all().some((el) => { const file = files.get(el); return onSite(file) && !file.chip && !isOther(nameOf(file)) && !el.classList.contains('pic'); }),
    };
  };
})();
