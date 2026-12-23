'use strict';
// An email's HTML as the thread tab's page is given it (note 320, *As it's written*): parsed here, by parse5, as the HTML
// standard parses it, with scripts off as in a document the page would have parsed, into the tree the page builds the
// email's box from with createElement. The page never parses an email. Chromium's parser has steps that take far longer
// than an email's size (a direction decided over thousands of children, formatting tags rebuilt in each paragraph, a deep
// stack, <video> or <base> tags by the thousand), and nothing stops it once it has begun; parse5 takes the same steps
// here, in a worker stopped at a deadline (htmlTreeWorker.js).
//
// The tree holds what the page needs: each element the page keeps (KEEP) as it is, with its attributes; any other as a
// stand-in, with its name and attributes too, for the email's style rules to match as they would: LEFT_OUT, its words
// kept, or GONE (DROP), with all it holds; the words; and the text of each <style> block. No comments. Past MAX_DEPTH,
// deeper than Chromium's parser nests, an element is left out and its words kept. An email whose tree would be past a
// limit has none: it shows as text.

const crypto = require('node:crypto');

// parse5 is an ES module only, which a CommonJS file may import on any Node but require only from Node 20.19 and 22.12:
// VS Code 1.94, the oldest Agentic Works runs in, has Node 20.16. So what makes trees (the worker) imports it first,
// once, with loadParser; what only reads this file's names (pictures.js, on the host's thread) never loads it.
let parser = null;

// kept as they are (media/emailHtml.js keeps these, and a test holds the two lists to each other)
const KEEP = new Set(['a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption',
  'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font',
  'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'main', 'mark', 'nav', 'ol',
  'p', 'pre', 'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table', 'tbody', 'td',
  'tfoot', 'th', 'thead', 'tr', 'tt', 'u', 'ul', 'var', 'wbr']);
// gone with all they hold; any other tag (Outlook's o:p, a form, a label) is left out and keeps its words. So is an SVG or
// MathML part, whatever its tag.
const DROP = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'noframes', 'object', 'embed', 'noembed', 'applet',
  'template', 'noscript', 'svg', 'math', 'head', 'title', 'meta', 'link', 'base', 'input', 'button', 'select', 'textarea',
  'option', 'optgroup', 'datalist', 'audio', 'video', 'source', 'track', 'canvas', 'map', 'area', 'portal', 'dialog', 'xml']);
const LEFT_OUT = '+';   // a stand-in's tag: this, then its name (no HTML tag's name starts with either)
const GONE = '-';
const NAME_LONGEST = 64;   // a stand-in's name longer than this (than any HTML's own) isn't kept
const MAX_DEPTH = 512;
const HTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';

// The limits:
// - made: the elements parse5 makes, those it rebuilds in each paragraph too. A megabyte of paragraphs makes 48,000.
// - elements: those in the tree, stand-ins too; the page makes each once to match the email's style rules against, and
//   each it keeps once more.
// - attributes, chars: the tree's attributes, and its characters (attributes' names and values, words, style blocks,
//   stand-ins' names). An element rebuilt in each paragraph has its attributes each time.
const LIMITS = Object.freeze({ made: 200000, elements: 60000, attributes: 500000, chars: 4e6 });
const STOP = Symbol('stop');

/** A name for `html`, for the page to know it again at the next read: the same HTML, the same key. */
const keyOf = (html) => crypto.createHash('sha1').update(html).digest('base64');

/** Imports parse5 for treeOf, once: a Promise, rejected when it can't be. */
async function loadParser() {
  if (!parser) parser = await import('parse5');
}

/**
 * The tree the page builds an email from, as { tree, over, key, size }. tree is { html, body, styles, kids, quirks }:
 * html and body are those elements' attributes, styles the text of each <style> block in order (but a template's), kids
 * the body's, and quirks whether the parser read the email in quirks mode (no doctype, or an old one). An element is
 * [tag, attributes, kids]: its tag, or LEFT_OUT or GONE and its name (none past NAME_LONGEST); its attributes as
 * [name, value, name, value…]; kids its words (strings, those side by side made one) and elements. With no tree, over
 * says why: the limit passed ('made', 'elements', 'attributes', 'chars'), or 'failed' when it couldn't be made (parse5
 * not imported among the reasons: loadParser first). key, size, arrays and strings are there with a tree: size what it
 * comes to as JSON, which a post to the page is sent as, and arrays and strings how many it holds, which the tab's copy
 * of a post takes longest over (src/thread.js).
 */
function treeOf(html, limits = LIMITS) {
  if (typeof html !== 'string' || !parser) return { tree: null, over: 'failed' };
  const { parse, defaultTreeAdapter } = parser;
  const counts = { made: 0, elements: 0, attributes: 0, chars: 0 };
  let over = null;
  const add = (what, n) => {
    counts[what] += n;
    if (counts[what] > limits[what]) { over = what; throw STOP; }
  };
  const adapter = {
    ...defaultTreeAdapter,
    createElement(tag, ns, attrs) { add('made', 1); return defaultTreeAdapter.createElement(tag, ns, attrs); },
  };
  try {
    const doc = parse(html, { treeAdapter: adapter, scriptingEnabled: false });
    const tree = build(doc, add);
    return { tree, over: null, key: keyOf(html), size: JSON.stringify(tree).length, ...valuesOf(tree) };
  } catch (e) {
    return { tree: null, over: e === STOP ? over : 'failed' };
  }
}

/** The arrays and strings of a tree (each of its arrays holds strings and arrays only). */
function valuesOf(tree) {
  let arrays = 0, strings = 0;
  for (const stack = [tree.html, tree.body, tree.styles, tree.kids]; stack.length;) {
    const a = stack.pop();
    arrays++;
    for (const x of a) if (typeof x === 'string') strings++; else stack.push(x);
  }
  return { arrays, strings };
}

// a media query that holds on any screen, whatever its size: all, screen, or not another device's
const ON_SCREEN = /^[ \t\n\r\f]*(?:(?:only[ \t\n\r\f]+)?(all|screen)|not[ \t\n\r\f]+([a-z-]+))[ \t\n\r\f]*$/i;

/** Whether a <style> element applies on a screen, as Chromium has it: one of HTML or SVG (a MathML one is no style
 *  block), not of a type other than CSS (an SVG's, as written), nor one whose media holds on no screen, or only on some
 *  (a width): the page applies no @media rule either (media/emailHtml.js). */
function onScreen(n) {
  if (n.namespaceURI !== HTML_NS && n.namespaceURI !== SVG_NS) return false;
  const attr = (name) => { const a = n.attrs.find((x) => x.name === name); return a ? a.value : null; };
  const type = attr('type'), media = attr('media');
  if (type && !(n.namespaceURI === HTML_NS ? /^text\/css$/i.test(type) : type === 'text/css')) return false;
  if (media === null || /^[ \t\n\r\f]*$/.test(media)) return true;
  return media.split(',').some((q) => {
    const m = ON_SCREEN.exec(q);
    return !!m && (m[1] !== undefined || !/^(all|screen)$/i.test(m[2]));
  });
}

/** The tree of parse5's document `doc`, each element, attribute and character counted with add(what, n). */
function build(doc, add) {
  const childrenOf = (n) => (n && n.childNodes) || [];
  const html = childrenOf(doc).find((n) => n.nodeName === 'html') || null;
  const body = childrenOf(html).find((n) => n.nodeName === 'body') || null;   // a frameset's document has none
  const attrsOf = (n) => {
    const out = [];
    if (!n) return out;
    add('attributes', n.attrs.length);
    for (const a of n.attrs) { add('chars', a.name.length + a.value.length); out.push(a.name, a.value); }
    return out;
  };
  const words = (into, s) => {
    add('chars', s.length);
    if (typeof into[into.length - 1] === 'string') into[into.length - 1] += s; else into.push(s);
  };
  const standIn = (as, n) => {
    add('elements', 1);
    const name = n.tagName.length > NAME_LONGEST ? '' : n.tagName;
    add('chars', name.length);
    return [as + name, attrsOf(n), []];
  };

  // each <style> block's words that applies on a screen (onScreen), in the order of the document: a template's content
  // isn't among its nodes. A node's children go on the stack one by one: a call's arguments are on the thread's stack,
  // and an element's children may be a megabyte of comments.
  const styles = [];
  const stackUp = (stack, nodes) => { for (let i = nodes.length - 1; i >= 0; i--) stack.push(nodes[i]); };
  for (const stack = [...childrenOf(doc)].reverse(); stack.length;) {
    const n = stack.pop();
    if (n.tagName === 'style' && onScreen(n)) {
      let text = '';
      for (const inner = [...childrenOf(n)].reverse(); inner.length;) {
        const t = inner.pop();
        if (t.nodeName === '#text') text += t.value; else stackUp(inner, childrenOf(t));
      }
      add('chars', text.length);
      styles.push(text);
    }
    stackUp(stack, childrenOf(n));
  }

  // the body's elements and words, deep first, one level after another (no step of it goes deeper in the stack)
  const kids = [];
  const steps = [{ nodes: childrenOf(body), at: 0, into: kids, depth: 0 }];
  while (steps.length) {
    const step = steps[steps.length - 1];
    if (step.at >= step.nodes.length) { steps.pop(); continue; }
    const n = step.nodes[step.at++];
    if (n.nodeName === '#text') { words(step.into, n.value); continue; }
    if (!n.tagName) continue;   // a comment
    if (n.namespaceURI !== HTML_NS || DROP.has(n.tagName)) {
      step.into.push(standIn(GONE, n));
      continue;
    }
    if (step.depth >= MAX_DEPTH) {   // left out, its words and what it holds put where it is
      steps.push({ nodes: childrenOf(n), at: 0, into: step.into, depth: step.depth });
      continue;
    }
    let el;
    if (KEEP.has(n.tagName)) {
      add('elements', 1);
      el = [n.tagName, attrsOf(n), []];
    } else el = standIn(LEFT_OUT, n);
    step.into.push(el);
    steps.push({ nodes: childrenOf(n), at: 0, into: el[2], depth: step.depth + 1 });
  }
  // with no doctype, or an old one, the parser reads the email in quirks mode, where Chromium matches a rule's classes
  // and ids in any case: the page matches them so (media/emailHtml.js)
  return { html: attrsOf(html), body: attrsOf(body), styles, kids, quirks: doc.mode === 'quirks' };
}

module.exports = { treeOf, loadParser, keyOf, LIMITS, KEEP, DROP, LEFT_OUT, GONE, MAX_DEPTH };
