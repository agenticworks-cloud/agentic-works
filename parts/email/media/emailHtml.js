// An email as the thread tab shows it (note 320, *As it's written*). The host parses the email's HTML and gives the page
// its tree (src/htmlTree.js): the page never parses an email. It builds the email's box from the tree with
// createElement, with only what can't run, load or reach outside the box: formatting tags, and the attributes and
// styles that lay it out and colour it. Styles come from its style attributes and from its <style> blocks, applied here
// to what they match, since the tab's security policy lets no style block in and its box would keep them anyway. A link
// opens through the host (onLink), by its words, and only when its address is https. A picture is a slot the page
// fills: one sent with the email (cid:) once the host has fetched it, one on the web (https) only after Show pictures;
// one written into the email (a data: PNG, JPEG, GIF or WebP) shows at once, and any other never loads.
(function () {
  'use strict';
  const d = document;
  // kept as they are, with their allowed attributes and styles (the host's tree keeps these, src/htmlTree.js)
  const KEEP = new Set(['a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption',
    'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font',
    'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'main', 'mark', 'nav', 'ol',
    'p', 'pre', 'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table', 'tbody', 'td',
    'tfoot', 'th', 'thead', 'tr', 'tt', 'u', 'ul', 'var', 'wbr']);
  // The tree's stand-in for any other tag is this, then its name: one left out keeps its words (Outlook's o:p, a form, a
  // label), and one gone holds nothing (a script, a video, an SVG picture).
  const LEFT_OUT = '+';
  const GONE = '-';

  const SIZE = /^\d{1,5}(\.\d+)?(%|px)?$/i;
  const COUNT = /^\d{1,3}$/;
  const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
  const VALIGN = /^(top|middle|bottom|baseline)$/i;
  const CELL = { width: SIZE, height: SIZE, bgcolor: COLOR, colspan: COUNT, rowspan: COUNT, valign: VALIGN, nowrap: true };
  // the attributes each tag may keep, with what their value must be; true: any text (a title, a picture's words)
  const ATTRS = {
    '*': { dir: /^(ltr|rtl|auto)$/i, lang: /^[a-z]{1,8}(-[a-z0-9]{1,8})*$/i, title: true,
      align: /^(left|right|center|justify|top|middle|bottom|baseline|absmiddle|texttop)$/i },
    table: { width: SIZE, height: SIZE, border: SIZE, cellpadding: SIZE, cellspacing: SIZE, bgcolor: COLOR },
    td: CELL, th: CELL,
    tr: { height: SIZE, bgcolor: COLOR, valign: VALIGN },
    tbody: { valign: VALIGN }, thead: { valign: VALIGN }, tfoot: { valign: VALIGN },
    col: { span: COUNT, width: SIZE, valign: VALIGN }, colgroup: { span: COUNT, width: SIZE, valign: VALIGN },
    img: { alt: true, width: SIZE, height: SIZE, border: SIZE, hspace: SIZE, vspace: SIZE },
    font: { color: COLOR, size: /^[+-]?[1-7]$/, face: /^[\w\s,'"-]{1,200}$/ },
    ol: { start: /^-?\d{1,6}$/, type: /^[1aAiI]$/, reversed: true },
    ul: { type: /^(disc|circle|square)$/i },
    li: { value: /^-?\d{1,6}$/, type: /^([1aAiI]|disc|circle|square)$/ },
    hr: { size: SIZE, width: SIZE, noshade: true, color: COLOR },
  };
  const SIDES = ['top', 'right', 'bottom', 'left'];
  // the styles an email may keep: they lay it out and colour it, and none can take a picture or a place outside its box
  // (no position, no transform, no background-image). Read one by one, as longhands, which every engine gives back.
  const STYLES = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
    'line-height', 'text-align', 'text-decoration', 'text-transform', 'text-indent', 'text-overflow', 'letter-spacing',
    'word-spacing', 'white-space', 'word-break', 'overflow-wrap', 'vertical-align', 'direction',
    ...SIDES.map((s) => `padding-${s}`), ...SIDES.map((s) => `margin-${s}`),
    ...SIDES.flatMap((s) => [`border-${s}-width`, `border-${s}-style`, `border-${s}-color`]),
    'border-collapse', 'border-spacing', 'border-radius', 'width', 'height', 'min-width', 'max-width', 'min-height',
    'max-height', 'box-sizing', 'display', 'visibility', 'opacity', 'overflow', 'overflow-x', 'overflow-y', 'float', 'clear',
    'list-style-type', 'list-style-position', 'table-layout', 'caption-side', 'empty-cells'];
  // the displays an email may keep, those it lays out with; any other is left out. Nested, a ruby-text, an inline box of
  // WebKit's and an inline flow-root crashed Chromium's renderer, and no email lays out with a ruby, a math, or its
  // parent's (note 320). A display of two words is kept or not as Chromium reads it back: VS Code 1.94's (Chromium 124)
  // reads a block flex as a flex, but an inline flow-root as itself, which is left out; Chrome 150 reads that as an
  // inline-block, which is kept and counted as one. Either is safe.
  const DISPLAYS = new Set(['none', 'block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'table',
    'inline-table', 'table-row-group', 'table-header-group', 'table-footer-group', 'table-row', 'table-cell',
    'table-column-group', 'table-column', 'table-caption', 'list-item', 'flow-root', 'contents']);
  // a value that could load something, or read what isn't the email's own, whatever the property
  const BAD_VALUE = /url\s*\(|image-set|image\s*\(|element\s*\(|cross-fade|expression|javascript:|@import|attr\s*\(|var\s*\(|env\s*\(/i;
  const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]*$/i;
  // what an email's style blocks may cost the page: rules read, selectors matched, and styles set on what they match;
  // past any of them the rest are left out, and its style attributes still apply. A selector longer than any email's
  // own is left out on its own, and so is one past MATCH_MOST: what its selectors cost to match, each its length times
  // what matching looks through for each element (itself, or it and its parents for one with a combinator, and the
  // element before each of them for a +; their classes, or their attributes, for one that looks for a class or an
  // attribute; and the siblings walked to find each one's place, for an :nth-child(); sizeOf). Matching stops too once
  // it has taken MATCH_MS by the page's clock, read before each selector, and one selector runs to its end. MATCH_RATE
  // is more than the most a unit of that count took Chromium, in ms (2.36 millionths, for a short :is() list of
  // names): a selector is begun only when its count, at that rate, would end within its build's time (render's until),
  // so it can't take the build past it (note 320).
  const RULES_MOST = 500;
  const SELECTORS_MOST = 1000;
  const WORK_MOST = 200000;
  const SELECTOR_LONGEST = 500;
  const MATCH_MOST = 5e8;
  const MATCH_MS = 300;
  const MATCH_RATE = 2.5e-6;

  /** Each allowed style of a declaration block, as (name, value, priority): a display only when it's one of DISPLAYS. */
  function stylesOf(decl, put) {
    for (const name of STYLES) {
      let v = decl.getPropertyValue(name);
      if (name === 'display') { v = v.trim().toLowerCase(); if (!DISPLAYS.has(v)) continue; }
      if (v && v.length <= 300 && !BAD_VALUE.test(v)) put(name, v.trim(), decl.getPropertyPriority(name));
    }
  }

  /** One declaration onto a style as the cascade has it: one that isn't !important doesn't replace one that is. */
  function setStyle(style, name, value, prio) {
    if (!prio && style.getPropertyPriority(name) === 'important') return;
    style.setProperty(name, value, prio);
  }

  // a property's name, as every engine's are: letters and -. Not a custom property's (--x), which no email keeps, and
  // whose names are the email's own: each one set grows the list Chromium looks the next one up in (note 320).
  const PROPERTY = /^-?[a-z][a-z-]*$/;

  /** The declarations of a style's text (a style attribute, a rule's body), as (name, value, priority): split at its
   *  own semicolons, not those in quotes or brackets, with its comments left out, and those of a name that isn't a
   *  property's. */
  function declarations(text, each) {
    const s = String(text || '');
    let part = '', depth = 0, i = 0;
    const flush = () => {
      const at = part.indexOf(':'), name = part.slice(0, at).trim().toLowerCase();
      let value = part.slice(at + 1).trim(), prio = '';
      part = '';
      const imp = /!\s*important$/i.exec(value);
      if (imp) { prio = 'important'; value = value.slice(0, imp.index).trim(); }
      if (at > 0 && value && PROPERTY.test(name)) each(name, value, prio);
    };
    while (i < s.length) {
      const c = s[i];
      if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; part += ' '; continue; }
      if (c === '"' || c === "'") {
        const from = i;
        i++; while (i < s.length && s[i] !== c) i += s[i] === '\\' ? 2 : 1;
        i++; part += s.slice(from, i); continue;
      }
      if (c === '(') depth++;
      else if (c === ')' && depth > 0) depth--;
      else if (c === ';' && depth === 0) { flush(); i++; continue; }
      part += c; i++;
    }
    flush();
  }

  /** Each allowed style a style's text sets, as stylesOf gives them. Each declaration goes through setProperty on an
   *  element of the page's that is never put on it, which the tab's security policy allows (it lets no style attribute
   *  in), and which expands shorthands and drops what it can't read. */
  function stylesOfText(text, put) {
    const scratch = d.createElement('div');
    declarations(text, (name, value, prio) => setStyle(scratch.style, name, value, prio));
    stylesOf(scratch.style, put);
  }

  /** The rules of a <style> block's text, each as { selector, block } when it's read, so reading stops where its reader
   *  does: comments, quoted text and @-rules (@media, @import, @font-face) are stepped over, and the rules inside an
   *  @-rule are left out with it. Each character is read once. */
  function* cssRules(text) {
    const s = String(text || '').replace(/<!--|-->/g, ' ');
    let i = 0, sel = '', lead = '';   // the selector so far, and its first character that isn't a space
    const comment = () => { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; };
    const quoted = (q) => { i++; while (i < s.length && s[i] !== q) i += s[i] === '\\' ? 2 : 1; i++; };
    const block = () => {   // from the '{' at i to its '}', i left after it
      const start = i + 1;
      let depth = 0;
      while (i < s.length) {
        const c = s[i];
        if (c === '/' && s[i + 1] === '*') { comment(); continue; }
        if (c === '"' || c === "'") { quoted(c); continue; }
        if (c === '{') depth++;
        else if (c === '}' && --depth === 0) { i++; return s.slice(start, i - 1); }
        i++;
      }
      return s.slice(start);
    };
    while (i < s.length) {
      const c = s[i];
      if (c === '/' && s[i + 1] === '*') { comment(); continue; }
      if (c === '"' || c === "'") { const from = i; quoted(c); sel += s.slice(from, i); lead = lead || c; continue; }
      if (c === '{') {
        const body = block(), selector = sel.trim();
        sel = ''; lead = '';
        if (selector && selector[0] !== '@') yield { selector, block: body };
        continue;
      }
      if ((c === ';' && lead === '@') || c === '}') { sel = ''; lead = ''; i++; continue; }   // @import, @charset; a stray }
      sel += c; i++;
      if (!lead && c.trim()) lead = c;
    }
  }

  /** A selector list split at its own commas, not those inside :is(…) or [title="a,b"]. */
  function selectors(list) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === ',' && depth === 0) { out.push(list.slice(from, i)); from = i + 1; }
    }
    out.push(list.slice(from));
    return out.map((x) => x.trim()).filter(Boolean);
  }

  /** A selector with its CSS escapes read as a selector engine reads them: \61 or \000061 (a space after it is its
   *  own) is a, and \h is h. */
  const unescaped = (sel) => sel.replace(/\\(?:([0-9a-f]{1,6})[ \t\n\r\f]?|([^0-9a-f\n\r\f]))/gi, (all, hex, ch) => {
    if (ch !== undefined) return ch;
    const code = parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '\uFFFD';
  });

  // The pseudo-classes a selector the page matches may have. Each looks at the element itself, or at its place among
  // its siblings, in a document of the email's elements alone (matchedDoc), where the node next to an element is an
  // element; :nth-child() and :nth-last-child() take a count (2n + 1, odd, 3), and find the place by walking siblings,
  // which counts (sizeOf); :not(), :is() and :where() take a list of plain parts: no combinator, and no :not(), :is()
  // or :where().
  const PSEUDO = new Set(['first-child', 'last-child', 'only-child', 'link', 'any-link', 'visited', 'root']);
  const COUNTED = new Set(['nth-child', 'nth-last-child']);
  const LISTED = new Set(['not', 'is', 'where']);
  const COUNT_IN = /^(?:[+-]?\d*n(?:\s*[+-]\s*\d+)?|[+-]?\d+|odd|even)$/i;
  const lowerAscii = (s) => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());

  /** How matching a selector walks the email, as { up, next, classes, attributes, siblings }, or null for one the page
   *  passes over. It's read once, as an engine reads it: a comment is nothing, and an escape is the character it stands
   *  for. Only a selector of names (or *), #ids, .classes, [attributes] whole or by their start (^=), end ($=) or first
   *  part (|=), and the pseudo-classes above, joined by a space, a > or a +, but not a + right after a +, is matched:
   *  what else an engine reads (a ~, :empty, the *-of-type ones, *= and ~=, :has(), :lang(), :dir(), brackets left
   *  open at the end) can cost it each element's siblings, its words, a whole value, or more.
   *  - up: each element looks up through its parents (any combinator);
   *  - next: and at the element before each of them (a +); a + right after a + would look at the element before that
   *    one, which sizeOf doesn't count;
   *  - classes, attributes: it looks for a class, or an attribute, through each element's;
   *  - siblings: it finds each element's place among its siblings (:nth-child(), :nth-last-child()), which Chromium
   *    walks them for (sizeOf). */
  function shapeOf(sel) {
    const n = sel.length;
    let i = 0, up = false, next = false, classes = false, attributes = false, siblings = false, plus = false;
    const comments = () => { while (sel.startsWith('/*', i)) { const e = sel.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; } };
    const space = () => {
      for (let any = false; ; i++, any = true) {
        comments();
        if (i >= n || !' \t\n\r\f'.includes(sel[i])) return any;
      }
    };
    // a name as written (letters, digits, _ and -, what's past ASCII, and escapes): '' for none, null for a \ that
    // escapes nothing
    const name = () => {
      const from = i;
      while (i < n) {
        if (/[A-Za-z0-9_-]/.test(sel[i]) || sel.charCodeAt(i) >= 0x80) i++;
        else if (sel[i] !== '\\') break;
        else if (i + 1 >= n || '\n\r\f'.includes(sel[i + 1])) return null;
        else { const hex = /^[0-9a-f]{1,6}[ \t\n\r\f]?/i.exec(sel.slice(i + 1, i + 8)); i += 1 + (hex ? hex[0].length : 1); }
      }
      return sel.slice(from, i);
    };
    const word = () => { const w = name(); return w && lowerAscii(unescaped(w)); };
    const quoted = () => {   // a value in quotes, its quote at i
      const q = sel[i];
      for (i++; i < n && sel[i] !== q; i++) if (sel[i] === '\\') i++;
      return i++ < n;
    };
    const attribute = () => {   // its [ at i
      i++; space();
      if (!name()) return false;   // a namespace's * or | first
      space();
      if (sel[i] !== ']') {
        if (sel[i] === '=') i++;
        else if ('^$|'.includes(sel[i] || 'x') && sel[i + 1] === '=') i += 2;
        else return false;   // ~= and *= look through a whole value, and a | alone is a namespace's
        space();
        if (sel[i] === '"' || sel[i] === "'" ? !quoted() : !name()) return false;
        space();
        if (sel[i] !== ']' && !/^[is]$/.test(word() || '')) return false;   // its case: i or s
        space();
      }
      if (sel[i] !== ']') return false;
      i++;
      return (attributes = true);
    };
    const compound = (inList) => {   // true when at least one part of it is read
      comments();
      let any = sel[i] === '*';
      if (any) i++;
      else { const t = name(); if (t === null) return false; any = t !== ''; }
      for (;;) {
        comments();
        const c = sel[i];
        if (c === '#' || c === '.') {
          i++;
          if (!name()) return false;
          if (c === '.') classes = true;
        } else if (c === '[') {
          if (!attribute()) return false;
        } else if (c === ':') {
          i++;
          const p = word();   // none after a second :, an element's part (::before)
          if (!p) return false;
          if (sel[i] !== '(') {
            if (!PSEUDO.has(p)) return false;
          } else if (COUNTED.has(p)) {
            const close = sel.indexOf(')', i);
            if (close < 0 || !COUNT_IN.test(sel.slice(i + 1, close).trim())) return false;
            i = close + 1;
            siblings = true;
          } else if (LISTED.has(p) && !inList) {
            i++;
            if (!list()) return false;
          } else return false;
        } else return any;
        any = true;
      }
    };
    const list = () => {   // after the ( of a :not(, :is( or :where(, up to its )
      for (;;) {
        space();
        if (!compound(true)) return false;
        space();
        if (sel[i] !== ',') return sel[i++] === ')';
        i++;
      }
    };
    space();
    for (;;) {
      if (!compound(false)) return null;
      const spaced = space();
      if (i >= n) return { up, next, classes, attributes, siblings };
      const after = plus;
      plus = sel[i] === '+';
      if (plus && after) return null;
      if (sel[i] === '>' || plus) { i++; space(); } else if (!spaced) return null;
      up = true;
      next = next || plus;
    }
  }

  // Chromium finds an element's place for an :nth-child() by walking its siblings before it, and for an
  // :nth-last-child() those after it, each time it looks at it, till a walk passes WALKED of them: then it keeps that
  // parent's places, found in one walk of its children (note 320)
  const WALKED = 32;

  /** What matching looks through in the document of the email's elements, counted in one walk: for a selector that
   *  looks at each element only (once), the elements, their classes and their attributes, and the siblings walked to
   *  find each one's place, WALKED a side at most; for one that looks up through each element's parents too (up), the
   *  same summed along each element's way to the top, and the classes and attributes of the element before each one on
   *  the way (beforeClasses, beforeAttributes), which a + looks at. A class is looked for through an element's class
   *  names one by one, and an attribute through its attributes. */
  function sizeOf(doc) {
    const once = { elements: 0, classes: 0, attributes: 0, siblings: 0 };
    const up = { elements: 0, classes: 0, attributes: 0, siblings: 0, beforeClasses: 0, beforeAttributes: 0 };
    // summed from the top down to each depth: the classes, attributes and siblings walked of the elements on the way,
    // and the classes and attributes of the element before each of them
    const path = { classes: [0], attributes: [0], siblings: [0], beforeClasses: [0], beforeAttributes: [0] };
    const before = { classes: [0, 0], attributes: [0, 0] };   // the element before the one at each depth: none yet
    const count = [0, 1], place = [0, 0];   // at each depth: the element and its siblings, and its place among them
    let e = doc.documentElement, d = 1;
    while (e) {
      const cls = e.getAttribute('class');
      const classes = cls ? (cls.match(/[^ \t\n\r\f]+/g) || []).length : 0, attributes = e.attributes.length;
      const siblings = Math.min(place[d], WALKED) + Math.min(count[d] - place[d] - 1, WALKED);
      path.classes[d] = path.classes[d - 1] + classes;
      path.attributes[d] = path.attributes[d - 1] + attributes;
      path.siblings[d] = path.siblings[d - 1] + siblings;
      path.beforeClasses[d] = path.beforeClasses[d - 1] + before.classes[d];
      path.beforeAttributes[d] = path.beforeAttributes[d - 1] + before.attributes[d];
      once.elements++; once.classes += classes; once.attributes += attributes; once.siblings += siblings;
      up.elements += d; up.classes += path.classes[d]; up.attributes += path.attributes[d];
      up.siblings += path.siblings[d];
      up.beforeClasses += path.beforeClasses[d]; up.beforeAttributes += path.beforeAttributes[d];
      before.classes[d] = classes; before.attributes[d] = attributes;   // for its next sibling
      if (e.firstElementChild) {
        const children = e.childElementCount;
        e = e.firstElementChild; d++;
        before.classes[d] = 0; before.attributes[d] = 0; count[d] = children; place[d] = 0;
        continue;
      }
      while (e && !e.nextElementSibling) { e = e.parentElement; d--; }
      if (e) place[d]++;
      e = e && e.nextElementSibling;
    }
    return { once, up };
  }

  /** Whether k is an element of the tree: [tag, attributes, kids]. */
  const isElement = (k) => Array.isArray(k) && typeof k[0] === 'string' && Array.isArray(k[1]) && Array.isArray(k[2]);
  /** The value of the attribute `name` among an element's (the tree's [name, value, name, value…]), or null. */
  const attrOf = (at, name) => {
    for (let i = 0; i + 1 < at.length; i += 2) if (at[i] === name) return String(at[i + 1]);
    return null;
  };

  // The document an email's style rules are matched in holds its elements alone, made from the tree: no words, and no
  // comments. A tag the page keeps is that HTML element there; any other, and a <bdi>, is an element of no kind HTML
  // has (one of STAND_IN's, by its name), which does nothing an HTML element would (a <video>, a <base>, an <input>, a
  // <bdi> deciding its direction) and still matches its rules by its name. Each is given its class and id, then its
  // other attributes up to MATCHED_ATTRS, as Chromium looks for each one set among those the element has: none that
  // sets a style or a direction, loads a picture or runs (NOT_MATCHED).
  const STAND_IN = 'urn:x-pigeon:stand-in';
  const MATCHED_ATTRS = 64;
  const NOT_MATCHED = /^(on|(style|dir|src|srcset|lowsrc|dynsrc|background|ping|poster)$)/;

  /** The document of the email's elements, as { doc, of }: of is each element of the tree (body, the body's own,
   *  among them), its element in doc. Each is put in its parent while it holds nothing (render). For an email the parser
   *  read in quirks mode (quirks), where Chromium matches a rule's classes and ids in any case, it's in quirks mode too:
   *  only a parser makes such a document, and this one parses nothing (an empty string). */
  function matchedDoc(html, body, quirks, tick) {
    const m = quirks ? new DOMParser().parseFromString('', 'text/html') : d.implementation.createHTMLDocument();
    const of = new Map();
    const make = (tag) => {
      if (tag !== 'bdi' && KEEP.has(tag)) return m.createElement(tag);
      const name = tag[0] === LEFT_OUT || tag[0] === GONE ? tag.slice(1) : tag;
      try {
        // a name with a colon (Outlook's o:p) is an HTML element of no kind, as the parser makes it: another
        // namespace's would be split at the colon
        return name.includes(':') ? m.createElement(name) : m.createElementNS(STAND_IN, name);
      } catch (_) {
        return m.createElementNS(STAND_IN, 'x');   // a name the DOM takes for none
      }
    };
    const give = (e, at) => {
      let n = 0;
      const set = (name, value) => { try { e.setAttribute(name, value); n++; } catch (_) { /* a name the DOM takes for none */ } };
      for (let i = 0; i + 1 < at.length; i += 2) if (at[i] === 'class' || at[i] === 'id') set(at[i], at[i + 1]);
      for (let i = 0; i + 1 < at.length && n < MATCHED_ATTRS; i += 2) {
        const name = at[i];
        if (typeof name === 'string' && name !== 'class' && name !== 'id' && !NOT_MATCHED.test(name)) set(name, at[i + 1]);
      }
    };
    const fill = (kids, into) => {
      for (const k of kids) {
        tick();
        if (!isElement(k)) continue;
        const e = make(k[0]);
        into.append(e);
        give(e, k[1]);
        of.set(k, e);
        fill(k[2], e);
      }
    };
    give(m.documentElement, html);
    give(m.body, body[1]);
    of.set(body, m.body);
    fill(body[2], m.body);
    return { doc: m, of };
  }

  /** A selector's specificity as one number: ids, then classes, attributes and pseudo-classes, then tags. */
  function specificity(sel) {
    const s = sel.replace(/"[^"]*"|'[^']*'/g, '').replace(/\([^)]*\)/g, '');
    const ids = (s.match(/#[\w-]+/g) || []).length;
    const classes = (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) || []).length;
    const tags = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]|::?[\w-]+/g, ' ').match(/[a-z][\w-]*/gi) || []).length;
    return ids * 1e6 + classes * 1e3 + tags;
  }

  /** The rules the email's <style> blocks (styles, their text) give each element of its tree, as rulesOf(element): its
   *  { spec, at, decls }, in the order they apply, by specificity, then by where the rule is. They are matched in the
   *  document of the email's elements (matchedDoc), made once a rule has a selector to match. A selector this engine
   *  can't read matches nothing, and neither does one shapeOf passes over, one longer than any email's own, or one past
   *  the budgets above. tick is render's: it stops the build once its time is up, and is given true before each
   *  selector, when it reads the page's clock, and what the selector's count may take, so one that wouldn't end in
   *  time stops it before it's begun. Once matching has taken MATCH_MS the selectors left are passed over first: none
   *  of them stops it. */
  function ruleStyles(styles, html, body, quirks, tick) {
    const found = new Map();   // an element of that document, its rules
    let matched = null, size = null, start = 0;
    let order = 0, rules = 0, parts = 0, work = 0, matching = 0;
    within: for (const text of styles) {
      for (const rule of cssRules(text)) {
        if (++rules > RULES_MOST) break within;
        const decls = [];
        stylesOfText(rule.block, (name, value, prio) => decls.push({ name, value, prio }));
        if (!decls.length) continue;
        for (const part of selectors(rule.selector)) {
          parts += part.split(',').length;   // each of a list in brackets (:is(.a, .b)) is one too
          if (parts > SELECTORS_MOST) break within;
          const shape = part.length > SELECTOR_LONGEST ? null : shapeOf(part);
          if (!shape) continue;
          if (!matched) {
            matched = matchedDoc(html, body, quirks, tick);
            size = sizeOf(matched.doc);
            start = performance.now();
          }
          const at = shape.up ? size.up : size.once;
          // with a +, each element on the way and the one before it, and the siblings walked for each
          const cost = part.length * ((at.elements + (shape.siblings ? at.siblings : 0)) * (shape.next ? 2 : 1)
            + (shape.classes ? at.classes + (shape.next ? at.beforeClasses : 0) : 0)
            + (shape.attributes ? at.attributes + (shape.next ? at.beforeAttributes : 0) : 0));
          if (matching + cost > MATCH_MOST) continue;   // a cheaper one after it may still be matched
          if (performance.now() - start >= MATCH_MS) break within;
          tick(true, cost * MATCH_RATE);
          matching += cost;
          let els;
          try { els = matched.doc.querySelectorAll(part); } catch (_) { continue; }
          work += els.length * decls.length;
          if (work > WORK_MOST) break within;
          const entry = { spec: specificity(part), at: order++, decls };
          for (const e of els) {
            const list = found.get(e);
            if (list) list.push(entry); else found.set(e, [entry]);
          }
        }
      }
    }
    for (const list of found.values()) list.sort((a, b) => a.spec - b.spec || a.at - b.at);
    return (k) => (matched && found.get(matched.of.get(k))) || [];
  }

  const decoded = (s) => { try { return decodeURIComponent(s); } catch (_) { return s; } };
  const list = (x) => (Array.isArray(x) ? x : []);

  // What laying an email out may cost Chromium on each slow path below (at its limit, up to about 1.2 s): an email may
  // come near several at once, and their times add, so each path's share of its limit is summed (render's load), and
  // past 1 the email shows as text (render's over, note 320); past either of the two hard limits (INLINE_BLOCKS_MOST,
  // INLINE_MOST) too.
  // Chromium lays each line out once more for each inline element it's in (INLINE_MOST of them nested in one block),
  // and more again for each that is a box on its lines, or draws a line under or through its words (BOXES_MOST: the
  // words and elements in each, summed over them); it draws a rounded or see-through one as one band through all its
  // lines (PAINTED_MOST, summed the same way); and inline-blocks nested near 320 deep crashed its renderer
  // (INLINE_BLOCKS_MOST). In an email with right-to-left words or directions, a block's time grows with the square of
  // its runs: each of its line breaks, once more for each inline element set apart for its direction around it, each
  // such element, each stretch of right-to-left words between others, and each mark that sets a direction apart. What
  // its blocks cost is summed, and may be what one block of RTL_RUNS_MOST runs costs.
  // In any email, Chromium sizes a table's cell in time that grows with the square of the elements set apart for their
  // direction in one word of it (one no line breaks inside), and draws the line of each element that draws one under or
  // through its words once more for each such on its line: what each word costs is summed, and may be what one word of
  // ISOLATES_MOST, or of UNDERLINES_MOST, costs. A block's small capitals cost it the square of their stretches of
  // lowercase letters, summed over its blocks (SMALL_CAPS_MOST); its quotations the square of their number in the whole
  // email (QUOTES_MOST); and each list item set to a number its list's items again, summed over its lists (what
  // NUMBERED_MOST of NUMBERED_MOST costs).
  const INLINE_BLOCKS_MOST = 32;
  const INLINE_MOST = 64;
  const BOXES_MOST = 1e6;
  const PAINTED_MOST = 20000;
  const RTL_RUNS_MOST = 10000;
  const ISOLATES_MOST = 2500;
  const UNDERLINES_MOST = 10000;
  const SMALL_CAPS_MOST = 5000;
  const QUOTES_MOST = 1000;
  const NUMBERED_MOST = 2000;
  // the tags laid out inline unless their style says otherwise; any other is a block of some kind (a table's part, an
  // item of a list)
  const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'br', 'cite', 'code', 'del', 'dfn', 'em', 'font', 'i', 'img',
    'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'tt', 'u', 'var', 'wbr']);
  // laid out inline as one, with lines of its own inside
  const ATOMIC = new Set(['inline-block', 'inline-table', 'inline-flex', 'inline-grid']);
  // an inline tag set apart for its direction, one that is a box on its lines as it is (a <mark>'s background, a <sub>
  // or <sup> raised), and one that draws a line under or through its words unless its style says otherwise (a link: one
  // the page makes)
  const ISOLATED = new Set(['bdi', 'bdo']);
  const BOXED = new Set(['mark', 'sub', 'sup']);
  const UNDERLINED = new Set(['a', 'u', 'ins', 'del', 's', 'strike', 'abbr']);
  // right-to-left words, and the marks that set a direction
  const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ؜‎‏‪-‮⁦-⁩\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
  // a stretch of right-to-left letters (and right-to-left marks) with nothing between them but spaces, stops and signs:
  // a letter or number of another direction, a number of their own (١٢), or a mark that sets a direction ends it; and
  // those marks (an embedding, an override, an isolate, and their ends), each a run of its own
  const RTL_LETTER = '\\u0590-\\u065f\\u066a-\\u06ef\\u06fa-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc\\u200f\\u{10800}-\\u{10fff}\\u{1e800}-\\u{1efff}';
  const RTL_STRETCH = new RegExp(`[${RTL_LETTER}](?:[^\\p{L}\\p{N}\\u200e\\u202a-\\u202e\\u2066-\\u2069]*[${RTL_LETTER}])*`, 'gu');
  const DIRECTION_MARKS = /[‪-‮⁦-⁩]/gu;
  // the small capitals Chromium makes of lowercase letters (a font-variant's), and a stretch of letters it makes them of
  const CAPS = /small-caps|petite-caps|unicase|titling-caps/i;
  const LOWER = /\p{Changes_When_Uppercased}+/gu;
  // what breaks a line wherever it is (a mark that ends a paragraph), and that and a newline where its style keeps one
  const BREAK = /[\u001c-\u001e\u0085\u{2029}]/gu;
  const BREAK_KEPT = /[\n\u001c-\u001e\u0085\u{2029}]/gu;
  const keepsNewlines = (whiteSpace) => !/^(normal|nowrap)$/.test(whiteSpace);
  // a space a line may break at (not a no-break one), where its style's white-space lets lines break at spaces
  const SPACE = /[ \t\n\r\f]/;
  const wrapsLines = (whiteSpace) => !/nowrap|^pre$/.test(whiteSpace);
  /** How many times a global pattern matches in s. */
  const count = (re, s) => { let n = 0; re.lastIndex = 0; while (re.exec(s)) n++; return n; };
  /** What a number's square grows by with one more than n. */
  const oneMore = (n) => 2 * n + 1;

  // A long text is laid out in pieces of at most PIECE characters, each a text node of its own: Chromium goes through a
  // text's runs of one script or font again for each of its lines, so its time for one text grows with the two together
  // (10,000 "a中 " 1 px wide: 1.2 s as one text, 0.05 s as 100), and it lays out adjacent text nodes as one text, in the
  // same box. A piece ends after a space in its second half, else where a character as the reader sees one (a grapheme)
  // ends; never inside one, and one longer than a piece is a piece of its own (note 320). media/thread.js cuts an
  // email's text the same way, and a test holds the two to each other.
  const PIECE = 200;
  const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  /** Where the piece of s from `from` ends, s going on past a piece from there. */
  function pieceEnd(s, from) {
    // after a space, unless what follows is one with it (an accent on it, or a CR's LF): what's before it doesn't
    // change that
    for (let i = from + PIECE; i > from + PIECE / 2; i--) {
      if (SPACE.test(s[i - 1]) && GRAPHEMES.segment(s.slice(i - 1, i + 2)).containing(1).index === 1) return i;
    }
    // else where the grapheme the piece's last character is in starts, or the first grapheme ends: read from the
    // piece's start, itself one's start, to a whole character past where it's asked, as all the text would read
    for (let size = PIECE + 2; ; size *= 2) {
      const part = s.slice(from, from + size), g = GRAPHEMES.segment(part).containing(PIECE);
      if (g.index > 0) return from + g.index;
      if (g.segment.length + 2 <= part.length || from + size >= s.length) return from + g.segment.length;
    }
  }
  /** s in pieces of at most PIECE characters (but for a grapheme longer than that, whole). */
  function pieces(s) {
    const out = [];
    let from = 0;
    while (s.length - from > PIECE) { const to = pieceEnd(s, from); out.push(s.slice(from, to)); from = to; }
    out.push(s.slice(from));
    return out;
  }

  // Chromium shapes a block's words in stretches, each from a forced line break, the block's edge, a box with an edge
  // or a word in another font to the next, across elements and text nodes, and its time for a stretch grows with the
  // square of the places in it where its font lacks a character and another's is taken: 150,000 Korean words, with the
  // spaces between them in the first font, took it 1.8 s in one stretch, and 0.13 s with an end every 200 characters;
  // so did Chinese or Arabic words with spaces, or "1中" with none. An empty span set to its line's top ends a stretch
  // and moves nothing (but for a kerning pair, a fraction of a pixel), and the email's selectors never see it (they're
  // matched in a document of its own elements). One goes where a piece of a text starts once the stretch it's in has
  // SHAPED_MOST characters, at a seam (below); or, once it has twice as many with none, at a joint.
  const SHAPED_MOST = 1000;
  // And Chromium looks for where a line may break from each line's start to the next such place, so its time for a long
  // word grows with its square: 300,000 Myanmar letters with no space took it 40 s in a paragraph, 300,000 Thai letters
  // 13 s. Where a piece of a text starts once the word it's in has gone UNBROKEN_MOST characters with no space, a <wbr>
  // lets a line break there, at a seam; or, once it has gone twice as long with none, at a joint.
  const UNBROKEN_MOST = 1000;
  // Where text before and text after meet, a seam: after a space, or between two letters or digits, but for one of a
  // script whose letters join, or a mark that joins the next letter to it (a virama: only those of Thai, Lao and the
  // accents of any script join none); there, an end or a <wbr> shows nothing (a line breaks there only where a word
  // that long would break anyway). Else a joint: between two characters as the reader sees them (an emoji, a flag or a
  // Korean syllable in its parts whole), but next to a joiner or another format character; there, one may show (a
  // stop's space, which Chromium trims by what's beside it, or two letters drawn as one, apart), which is why it goes
  // there only where a word goes on long with no seam (note 320). media/thread.js does the same, held to it by a test.
  const STUCK = /\p{Cf}/u;
  const JOINING = new RegExp(`[${['Arabic', 'Syriac', 'Nko', 'Mongolian', 'Mandaic', 'Manichaean', 'Psalter_Pahlavi', 'Phags_Pa',
    'Adlam', 'Hanifi_Rohingya', 'Sogdian'].map((s) => `\\p{Script=${s}}`).join('')}]`, 'u');
  const LETTER = /[\p{L}\p{N}]/u, MARK = /\p{M}/u, LOOSE_MARK = /[\p{Script=Inherited}\p{Script=Thai}\p{Script=Lao}]/u;
  const SEAM = 2, JOINT = 1;
  /** What text before and text after meet at: SEAM, JOINT, or 0 (inside a character as the reader sees one, or
   *  where nothing may go). */
  function meeting(before, after) {
    const x = [...before.slice(-2)].pop(), y = after ? String.fromCodePoint(after.codePointAt(0)) : '';
    if (!x || !y || GRAPHEMES.segment(x + y).containing(x.length).index !== x.length) return 0;
    if (STUCK.test(x) || STUCK.test(y) || MARK.test(y)) return 0;
    if (SPACE.test(x)) return SEAM;
    const ends = LETTER.test(x) || (MARK.test(x) && LOOSE_MARK.test(x));
    return ends && LETTER.test(y) && !JOINING.test(x) && !JOINING.test(y) ? SEAM : JOINT;
  }
  /** Whether what's gone on for `since` characters may end at a meeting of that kind, once it's gone `most`. */
  const due = (since, most, kind) => (kind === SEAM && since >= most) || (kind === JOINT && since >= 2 * most);

  // What an email's words cost Chromium to lay out (render's over 'words', note 320). An email may make a box as narrow
  // as it likes, or its letters as wide, and then each letter is a line: Chromium's time for a line grows with how far
  // into a word with no space it is, up to a point, as much as its script and its font say, and an email may name the
  // font. So each character costs (in µs, as this machine took them a letter a line in the slowest font it has for
  // them) its kind's base, and so much more for each character before it in its word, up to its most (PAGE_COST); a
  // space starts a word, and so do a line break, a block and a <wbr> the page puts. Each element costs ELEMENT_COST; in
  // all, they may cost WORDS_MOST. The kinds, by script: Latin, Greek, Cyrillic and the like, and Hebrew's letters (2 µs
  // in short words, but 12 in words of 1,000 whose letters kern, as AV, ΤΑ or 11 do: each line shapes its pair again);
  // Chinese, Japanese and Korean (4); Thai, Lao and Khmer, whose marks grow (25 in words of
  // 1,000); Arabic, which the Nastaliq font lays out the slowest of all (280 in words of 1,000, 70 in words of 50); and
  // any other, as Myanmar's letters, Hebrew's points, the letters of a script whose letters join, or an Indian script's
  // with a vowel sign before them (105 in words of 1,000, 34 in words of 50). A stop, a digit or a sign costs as its
  // word's letters do (as Latin's at a word's start), an emoji as a sign; but a sign past the first 65,536 characters
  // (a letter for mathematics, say) costs as a Thai letter does, and so does a mark of no script (an accent, a joiner).
  const PAGE_COST = [[2.5, 0.12, 14], [4.5, 0, 4.5], [3.5, 0.05, 60], [7, 1.2, 125], [1, 2.9, 330]];   // [base, more, most]
  const ELEMENT_COST = 13;   // a numbered list item's, the slowest
  const WORDS_MOST = 1.2e6;
  // the kinds, and what a text costs: media/thread.js has the same lines, held to these by a test
  const LATIN = 0, CJK = 1, THAI = 2, JOINED = 3, NASTALIQ = 4, CARRIED = 5, ACCENT = 6;
  const SIMPLE = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Ethiopic}\p{Script=Cherokee}]/u;
  const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Yi}]/u;
  const DICTIONARY = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;
  /** A character's kind (ch: one, of one or two units). */
  function kindOf(ch) {
    if (/\p{Script=Arabic}/u.test(ch)) return NASTALIQ;
    if (/\p{Script=Hebrew}/u.test(ch)) return /\p{M}/u.test(ch) ? JOINED : LATIN;
    if (SIMPLE.test(ch)) return LATIN;
    if (EAST_ASIAN.test(ch)) return CJK;
    if (DICTIONARY.test(ch)) return THAI;
    if (/\p{Script=Inherited}/u.test(ch)) return ACCENT;
    if (/\p{Script=Common}/u.test(ch)) return ch.length > 1 && !/\p{Emoji}/u.test(ch) ? THAI : CARRIED;
    return JOINED;
  }
  const kinds = new Uint8Array(0x10000);   // each character's kind once found, plus one; those past them in astral
  const astral = new Map();
  // A word that goes on past where the page would have put a <wbr> in it (at a joint, a piece late) is one it may put
  // none in: a format character (a word joiner, say) is next to each place a piece starts. Chromium looks for where a
  // line may break up to the word's end on each of its lines, so its time for one grows with the square of its length:
  // 40,000 characters of "1" and a word joiner by turns, 1 px wide, took it 1.5 s, and 20,000 0.53 s (note 320). Each
  // character past there costs STUCK_MORE more for each before it past there.
  const STUCK_FROM = 2 * UNBROKEN_MOST + PIECE, STUCK_MORE = 0.002;
  /** What a text costs to lay out, by the cost table given, its word going on from what `word` says (unbroken: its
   *  characters since a space; script: its letters' kind, or -1), which it leaves as the text's end does. */
  function costOf(s, word, table) {
    let cost = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 12 || c === 13) {   // a space (SPACE)
        word.unbroken = 0; word.script = -1; cost += table[LATIN][0];
        continue;
      }
      let k, units = 1;
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
        const ch = s.slice(i, i + 2);
        k = astral.get(ch);
        if (k === undefined) { k = kindOf(ch); astral.set(ch, k); }
        units = 2; i++;
      } else {
        k = kinds[c] - 1;
        if (k < 0) { k = kindOf(s[i]); kinds[c] = k + 1; }
      }
      if (k === CARRIED) k = word.script >= 0 ? word.script : LATIN;
      else if (k === ACCENT) k = THAI;
      else word.script = k;
      const [base, more, most] = table[k];
      for (let u = 0; u < units; u++) {
        word.unbroken++;
        cost += Math.min(base + more * word.unbroken, most);
        if (word.unbroken > STUCK_FROM) cost += STUCK_MORE * (word.unbroken - STUCK_FROM);
      }
    }
    return cost;
  }
  /** Whether a length (or lengths: 0 4px, 4px / 2px) is none at all: unset, or each a 0. */
  const zero = (v) => String(v).split(/[\s/]+/).every((x) => x === '' || /^[+-]?(0+\.?0*|\.0+)([a-z]{1,4}|%)?$/i.test(x));
  const seeThrough = (style) => {
    const v = style.getPropertyValue('opacity').trim();
    return v !== '' && !(parseFloat(v) >= (v.endsWith('%') ? 100 : 1));
  };
  /** Whether an inline element's style makes it a box on each of its lines: its padding, margin, border or background,
   *  its line raised or lowered, or it see-through. */
  function boxedBy(style) {
    const get = (name) => style.getPropertyValue(name).trim();
    for (const s of SIDES) {
      if (!zero(get(`padding-${s}`)) || !zero(get(`margin-${s}`))) return true;
      const line = get(`border-${s}-style`), width = get(`border-${s}-width`);
      if (line && line !== 'none' && line !== 'hidden' && !(width && zero(width))) return true;
    }
    const bg = get('background-color'), lift = get('vertical-align');
    return (bg !== '' && !/^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i.test(bg)) || (lift !== '' && lift !== 'baseline') || seeThrough(style);
  }
  /** Whether an inline element is drawn as one band through all its lines: rounded, or see-through. */
  const banded = (style) => !zero(style.getPropertyValue('border-radius')) || seeThrough(style);
  const TICKS = 256;     // a timed build's steps between readings of the page's clock (render)
  const STOPPED = {};   // what a timed build throws once its time is up, to its render

  /** Whether an inline element draws a line under or through its words: as its style says, or else as its tag does. */
  const underlines = (tag, style) => {
    const v = style.getPropertyValue('text-decoration').trim().toLowerCase();
    return v ? !/^(none|initial|unset)\b/.test(v) : UNDERLINED.has(tag);
  };

  /**
   * The email's box, built from the tree the host made of its HTML (src/htmlTree.js): { root, cids, web, any, load,
   * over }. root is a div.email-root holding it; cids are the pictures sent with the email that it shows (their
   * Content-IDs), web its https pictures, each once, in order; any says whether there is a word or a picture to show;
   * load is what laying it out costs Chromium, as a share of what one email may (each slow path's share of its limit
   * above, summed); over is why it would cost more than one may ('inline-blocks', 'inline', past those two hard limits;
   * else, its load over 1, the path with the largest share: 'boxes', 'painted', 'rtl', 'isolates', 'underlines',
   * 'small-caps', 'quotes', 'numbers', 'words'), or null. onLink(url, event) is a link's click. A tree it can't read shows
   * nothing. Given a time on the page's clock (until, from performance.now()), the build stops once the clock has passed
   * it, where it is, and gives { stopped: true } and no box: the clock is read every TICKS steps of the build (an element
   * or a text put in the box, or in the document its style rules are matched in, or a piece of a text), and before each
   * selector matched, which isn't begun if the time its count may take (MATCH_RATE) would pass it (note 320).
   */
  function render(tree, { onLink, until } = {}) {
    let steps = 0;
    const timed = typeof until === 'number' && until < Infinity;
    // now: read the clock at this step; ahead: what the step may take, which must end within the build's time
    const tick = timed ? (now, ahead = 0) => {
      if ((now || ++steps % TICKS === 0) && performance.now() + ahead >= until) throw STOPPED;
    } : () => {};
    try {
      return build(tree, onLink, tick);
    } catch (e) {
      if (e === STOPPED) return { stopped: true };
      throw e;
    }
  }

  /** render's build, with its tick: called at each step, it throws STOPPED once the build's time is up. */
  function build(tree, onLink, tick) {
    const t = tree && typeof tree === 'object' ? tree : {};
    const body = ['body', list(t.body), list(t.kids)];   // the body, as an element of the tree
    const rulesOf = ruleStyles(list(t.styles), list(t.html), body, t.quirks === true, tick);
    const root = d.createElement('div');
    root.className = 'email-root';
    const cids = new Set(), web = new Set();   // each once, in order
    // What laying the box out costs, counted as it's built: each element and each character on a line once for each
    // box around it there (boxes, and those drawn as a band, painted); the most inline elements around one in its block,
    // and the most inline-blocks around one anywhere; each block's runs and stretches of lowercase small capitals
    // (blocks); each word's elements set apart for their direction, and those that draw a line under or through their
    // words, summed over the words as squares (isolates, underlines); the quotations; each list's items, and those set
    // to a number (lists); whether there's a right-to-left word or direction anywhere (rtl); and what its words and
    // elements cost to lay out a letter a line (words). Where each is counted
    // is its place (at): its block, the inline elements around it there, those of them set apart for their direction,
    // and those that are boxes, the inline-blocks it's in, its list, and whether its style keeps a newline, breaks lines
    // at a space, or sets small capitals.
    const cost = { boxes: 0, painted: 0, inline: 0, atomics: 0, rtl: false, isolates: 0, underlines: 0, quotes: 0, words: 0 };
    const blocks = [], lists = [];
    const newList = () => { const list = { items: 0, numbered: 0 }; lists.push(list); return list; };
    const loose = newList();   // the items in no list
    /** A block's place, with what its parent's passes on (own). A block's isolates and underlines are its last word's;
     *  its shaped and tail, the characters of the stretch Chromium shapes in one go that its words are in, and its last;
     *  its unbroken and script, its last word's characters since a space and their kind (costOf). */
    const blockPlace = (own, atomics) => {
      const block = { runs: 0, caps: 0, isolates: 0, underlines: 0, shaped: 0, tail: '', unbroken: 0, script: -1 };
      blocks.push(block);
      return Object.assign({ block, inline: 0, isolates: 0, boxed: 0, painted: 0, atomics }, own);
    };
    /** A text into an element, in pieces, each a text node; before one, an end to a stretch Chromium shapes, and a
     *  place a line may break, where each is due. */
    const textInto = (k, to, block) => {
      for (const piece of pieces(k)) {
        tick();
        const kind = meeting(block.tail, piece);
        if (due(block.shaped, SHAPED_MOST, kind)) {
          const end = d.createElement('span');
          end.style.verticalAlign = 'top';
          to.append(end);
          block.shaped = 0;
        }
        if (due(block.unbroken, UNBROKEN_MOST, kind)) { to.append(d.createElement('wbr')); block.unbroken = 0; }
        to.append(d.createTextNode(piece));
        block.shaped += piece.length;
        cost.words += costOf(piece, block, PAGE_COST);
        block.tail = piece;
      }
    };
    /** An element made: what it costs to lay out. */
    const made = (out) => { cost.words += ELEMENT_COST; return out; };
    /** n characters, or an element (1), in their place. */
    const placed = (at, n) => {
      cost.boxes += n * at.boxed; cost.painted += n * at.painted;
      if (at.inline > cost.inline) cost.inline = at.inline;
      if (at.atomics > cost.atomics) cost.atomics = at.atomics;
    };
    const newWord = (block) => { block.isolates = 0; block.underlines = 0; };
    const breaks = (at, n) => {
      if (!n) return;
      at.block.runs += n * (1 + at.isolates);
      newWord(at.block);
    };
    /** What an element passes on to what it holds: whether its style keeps a newline, breaks lines at a space, or sets
     *  small capitals, each as its parent's unless it says otherwise, and its list (an <ol>'s or <ul>'s own). */
    function ownOf(k, style, tag, at) {
      const ws = style.getPropertyValue('white-space'), caps = style.getPropertyValue('font-variant').trim();
      const nowrap = (tag === 'td' || tag === 'th') && attrOf(k[1], 'nowrap') !== null;   // as a cell's sets it
      return {
        pre: ws ? keepsNewlines(ws) : tag === 'pre' || at.pre,
        wraps: ws ? wrapsLines(ws) : tag !== 'pre' && !nowrap && at.wraps,
        caps: caps && !/^(inherit|unset)$/i.test(caps) ? CAPS.test(caps) : at.caps,
        list: tag === 'ol' || tag === 'ul' ? newList() : at.list,
      };
    }
    /** The place of what an element holds: a block's own, or, for an inline element, its parent's with it counted. */
    function placeIn(k, out, tag, at) {
      const style = out.style;
      const shown = style.getPropertyValue('display'), display = shown || (INLINE.has(tag) ? 'inline' : 'block');
      const dir = (attrOf(k[1], 'dir') || '').trim(), hasDir = ATTRS['*'].dir.test(dir);   // as attrs keeps it
      if ((hasDir && dir.toLowerCase() === 'rtl') || style.getPropertyValue('direction') === 'rtl') cost.rtl = true;
      // an item of its list (one in no list, of all those), and one set to a number, as attrs keeps it
      const list = at.list || loose;
      if (shown ? shown === 'list-item' : tag === 'li') list.items++;
      if (tag === 'li' && ATTRS.li.value.test((attrOf(k[1], 'value') || '').trim())) list.numbered++;
      const own = ownOf(k, style, tag, at);
      if (display === 'contents') return Object.assign({}, at, own);   // laid out as what it holds
      if (display !== 'inline') {   // its lines end its parent's word
        newWord(at.block);
        return blockPlace(own, at.atomics + (ATOMIC.has(display) ? 1 : 0));
      }
      // set apart for its direction (its dir, its tag, or a block's, a <div>'s, laid out inline): a run of its block,
      // and one of its word
      const isolated = hasDir || ISOLATED.has(tag) || !INLINE.has(tag);
      if (isolated) { at.block.runs++; cost.isolates += oneMore(at.block.isolates++); }
      const underlined = underlines(tag, style);
      if (underlined) cost.underlines += oneMore(at.block.underlines++);
      const inner = Object.assign({}, at, own, { inline: at.inline + 1, isolates: at.isolates + (isolated ? 1 : 0) });
      if (isolated || underlined || BOXED.has(tag) || boxedBy(style)) inner.boxed++;
      if (banded(style)) inner.painted++;
      return inner;
    }

    function styleFrom(k, out) {
      const set = (name, value, prio) => setStyle(out.style, name, value, prio);
      for (const r of rulesOf(k)) for (const x of r.decls) set(x.name, x.value, x.prio);
      const style = attrOf(k[1], 'style');
      if (style !== null) stylesOfText(style, set);
    }
    // Its class names are left out, as its ids are: its rules for them are on its elements already (ruleStyles), and one
    // named as the box's own (email-root) would take the box's rules (emailHtml.css). An element is put in its box
    // while it holds nothing: in Chromium, putting one in another goes through each element it holds, so a box built
    // from the bottom up would have each element gone through once for each box it's in. It's given its attributes once
    // what it holds is in: Chromium looks through the words of one whose words decide its direction (dir="auto", or a
    // <bdi> with no ltr or rtl of its own, which is ltr till then) again with each child put in it. Each name it may keep
    // is looked for in the tree's: the page goes through no element's attributes (note 320).
    function attrs(k, out, tag) {
      // no prototype: an attribute named constructor or __proto__ finds no rule
      const allowed = Object.assign(Object.create(null), ATTRS['*'], ATTRS[tag]);
      const has = Object.create(null), at = k[1];
      for (let i = 0; i + 1 < at.length; i += 2) {
        const name = at[i];
        if (typeof name === 'string' && name in allowed && !(name in has)) has[name] = String(at[i + 1]);
      }
      for (const name in allowed) {
        if (!(name in has)) continue;
        const rule = allowed[name], v = has[name].trim();
        if (rule === true ? v.length <= 500 : rule.test(v)) out.setAttribute(name, v);
      }
    }
    function link(k, to, at) {
      const href = (attrOf(k[1], 'href') || '').trim();
      if (!/^https:\/\//i.test(href)) { walk(k[2], to, at); return; }   // its words, not a link
      const a = made(d.createElement('a'));
      styleFrom(k, a);
      to.append(a);
      placed(at, 1);
      walk(k[2], a, placeIn(k, a, 'a', at));
      attrs(k, a, 'a');
      a.setAttribute('href', '#');   // VS Code opens any other href itself, which would open the address a second time
      a.title = href;
      // a link inside another (through a table, which HTML allows) opens its own address, not the outer one's too
      a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (onLink) onLink(href, e); });
    }
    function picture(k) {
      const img = made(d.createElement('img'));
      attrs(k, img, 'img'); styleFrom(k, img);
      const at = (attrOf(k[1], 'src') || '').trim();
      if (/^cid:/i.test(at)) {
        const cid = decoded(at.slice(4));
        img.dataset.cid = cid;
        cids.add(cid);
      } else if (/^https:\/\//i.test(at)) {
        img.dataset.web = at;
        web.add(at);
      } else if (DATA_IMAGE.test(at)) img.setAttribute('src', at);
      return img;
    }
    function walk(kids, to, at) {
      for (const k of kids) {
        tick();
        if (typeof k === 'string') {
          textInto(k, to, at.block);
          placed(at, k.length);
          if (RTL.test(k)) { cost.rtl = true; at.block.runs += count(RTL_STRETCH, k) + count(DIRECTION_MARKS, k); }
          if (at.caps) at.block.caps += count(LOWER, k);
          breaks(at, count(at.pre ? BREAK_KEPT : BREAK, k));
          if (at.wraps && SPACE.test(k)) newWord(at.block);
          continue;
        }
        if (!isElement(k)) continue;
        const tag = k[0];
        if (tag[0] === GONE) continue;
        if (tag === 'a') { link(k, to, at); continue; }
        if (tag === 'img') { to.append(picture(k)); placed(at, 1); continue; }
        if (!KEEP.has(tag)) { walk(k[2], to, at); continue; }   // left out (LEFT_OUT), its words kept
        const out = made(d.createElement(tag));
        if (tag === 'bdi') out.setAttribute('dir', 'ltr');
        styleFrom(k, out);
        to.append(out);
        placed(at, 1);
        if (tag === 'br') breaks(at, 1);
        if (tag === 'br' && !out.style.getPropertyValue('display')) {   // a line break ends a stretch, and a word
          at.block.shaped = 0; at.block.tail = ''; at.block.unbroken = 0; at.block.script = -1;
        }
        if (tag === 'q') cost.quotes++;
        walk(k[2], out, placeIn(k, out, tag, at));
        if (tag === 'bdi') out.removeAttribute('dir');
        attrs(k, out, tag);
      }
    }

    // the body's colours as its old attributes give them, under its styles
    const bg = (attrOf(body[1], 'bgcolor') || '').trim(), text = (attrOf(body[1], 'text') || '').trim();
    if (COLOR.test(bg)) root.style.setProperty('background-color', bg);
    if (COLOR.test(text)) root.style.setProperty('color', text);
    styleFrom(body, root);
    if (root.style.getPropertyValue('direction') === 'rtl') cost.rtl = true;
    walk(body[2], root, blockPlace(ownOf(body, root.style, 'body', { pre: false, wraps: true, caps: false, list: null }), 0));
    const any = root.textContent.trim() !== '' || !!root.querySelector('img');
    // what its blocks' runs and small capitals cost, summed: the square of each block's; and its lists' items set to a
    // number, each times its list's items
    let runs = 0, caps = 0, numbered = 0;
    for (const b of blocks) { runs += b.runs * b.runs; caps += b.caps * b.caps; }
    for (const list of lists) numbered += list.numbered * list.items;
    // each slow path's share of what laying out one email may cost, its most being all of it: an email may come near
    // each at once, and their times add, so the shares do too (its load)
    const shares = [
      ['boxes', cost.boxes / BOXES_MOST],
      ['painted', cost.painted / PAINTED_MOST],
      ['rtl', cost.rtl ? runs / (RTL_RUNS_MOST * RTL_RUNS_MOST) : 0],
      ['isolates', cost.isolates / (ISOLATES_MOST * ISOLATES_MOST)],
      ['underlines', cost.underlines / (UNDERLINES_MOST * UNDERLINES_MOST)],
      ['small-caps', caps / (SMALL_CAPS_MOST * SMALL_CAPS_MOST)],
      ['quotes', (cost.quotes / QUOTES_MOST) ** 2],
      ['numbers', numbered / (NUMBERED_MOST * NUMBERED_MOST)],
      ['words', cost.words / WORDS_MOST],
    ];
    const load = shares.reduce((sum, [, share]) => sum + share, 0);
    const most = shares.reduce((a, b) => (b[1] > a[1] ? b : a));
    const over = cost.atomics > INLINE_BLOCKS_MOST ? 'inline-blocks' : cost.inline > INLINE_MOST ? 'inline' : load > 1 ? most[0] : null;
    return { root, cids: [...cids], web: [...web], any, load, over };
  }

  window.pigeonEmailHtml = { render, KEEP };
})();
