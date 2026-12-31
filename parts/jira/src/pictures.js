'use strict';
// The pictures in a ticket's or a page's text, for its tab (note 410, "Pictures"; note 420, "Pictures"). A text has a
// picture by an id and mostly by its file's name, too; the bytes are in one of the item's own files. This finds that
// file, reads it and gives it to the tab's page as a data URI, the only kind of picture its security policy allows from
// outside the extension. Nothing is asked for before the page asks for a picture, which it does as it comes into view.
const { JiraError } = require('./http');

const MAX = 8 * 1024 * 1024;    // of one picture, as in Teams
const AT_ONCE = 4;
const LOOK_AT = 20;             // of a ticket's files, to find a picture by its id: each costs a question
const REFUSED_MS = 5 * 60000;   // nothing is asked for that long after a refusal, as each has the sign-in renewed

const SHOWN = /^image\/(png|jpe?g|gif|webp)$/i;
const UNTYPED = /^(application|binary)\/octet-stream$/i;   // said of a file whose type isn't known
const SHOWN_NAME = /\.(png|jpe?g|gif|webp)$/i;
/** Whether a file is a picture the page can show, as far as the item's list of files tells. */
const isPicture = ({ name, type }) => SHOWN.test(type) || ((!type || UNTYPED.test(type)) && SHOWN_NAME.test(name));

// How the bytes of each kind of picture the page can show start
const STARTS = Object.entries({ png: /^\x89PNG\r\n\x1a\n/, jpeg: /^\xff\xd8\xff/, gif: /^GIF8[79]a/, webp: /^RIFF.{4}WEBP/s });
/** A picture's bytes as the page may show them, by what they are, whatever its name or its list says; null for anything else. */
function dataUri(bytes) {
  const start = bytes.toString('latin1', 0, 12), kind = STARTS.find(([, re]) => re.test(start));
  return kind ? `data:image/${kind[0]};base64,${bytes.toString('base64')}` : null;
}

/** The answer to `ask(key)`, asked for once per key and kept, unless it fails. */
function kept(ask) {
  const got = new Map();
  return (key) => {
    if (!got.has(key)) { const p = ask(key); got.set(key, p); p.catch(() => got.delete(key)); }
    return got.get(key);
  };
}
/** The file called `name`, where only one is. */
const onlyOne = (files, name) => { const same = files.filter((f) => f.name === name); return same.length === 1 ? same[0] : null; };
/** Whether a failure is the site's word on what was asked for (it is gone, or he may not see it), not one of the moment. */
const isAnswer = (e) => e instanceof JiraError && e.status < 500 && e.status !== 429;

/**
 * Finds a page's pictures. Confluence's list of files has the id a text has each by. A picture copied from another page
 * may still be that page's: its collection names the page. One he can't see, or that is gone, has no files for him. Where
 * no file has the id, the one file of its name is it.
 * @returns ({ id, name, collection }) → the file, { name, type, size, read(max) }, or null; and its names(): the name of
 *          each of the page's own files, by the id a text has it by
 */
function pageFiles(confluence, pageId) {
  const list = kept(async (page) => { try { return await confluence.attachments(page); } catch (e) { if (page !== pageId && isAnswer(e)) return []; throw e; } });
  const file = (page, f) => f && { ...f, read: (max) => confluence.attachment(page, f.id, max) };
  const find = async ({ id, name, collection }) => {
    const mine = (await list(pageId)).find((f) => f.fileId === id);
    if (mine) return file(pageId, mine);
    const from = (/^contentId-(\d+)$/.exec(collection) || [])[1] || pageId, files = await list(from);
    return file(from, files.find((f) => f.fileId === id) || onlyOne(files, name));
  };
  find.names = async () => new Map((await list(pageId)).map((f) => [f.fileId, f.name]));
  return find;
}

/**
 * Finds a ticket's pictures. Jira's list of files doesn't have the id a text has each by, only the address of a file's
 * bytes does. So the one file of a picture's name is it, and the ids are asked for only where the name doesn't tell:
 * several files have it (Jira itself calls every pasted picture image.png), or none.
 * @returns as pageFiles, without the names
 */
function ticketFiles(api, key) {
  const list = kept(async () => api.attachments(key));
  // a file whose id Jira won't tell is none of the text's; when it can't answer for now that isn't known, and the picture fails
  const idOf = kept(async (id) => { try { return await api.attachmentMedia(id); } catch (e) { if (isAnswer(e)) return null; throw e; } });
  const file = (f) => ({ ...f, read: (max) => api.attachment(f.id, max) });
  return async ({ id, name }) => {
    const all = await list(), same = all.filter((f) => f.name === name), wanted = String(id).toLowerCase();
    if (same.length === 1) return file(same[0]);
    const among = (same.length ? same : [...all.filter(isPicture), ...all.filter((f) => !isPicture(f))]).slice(0, LOOK_AT);
    for (let i = 0; i < among.length; i += AT_ONCE) {
      const some = among.slice(i, i + AT_ONCE), ids = await Promise.all(some.map((f) => idOf(f.id)));
      if (ids.includes(wanted)) return file(some[ids.indexOf(wanted)]);
    }
    return null;
  };
}

// A sign-in that was refused, not one that is only not there yet: `none` while a new one starts, `confluenceWait` while it is
// seen whether that has Confluence (confluenceSide.js)
const refused = (e) => e.name === 'ConfluenceUnavailable' || (e.name === 'SignInNeeded' && !['none', 'confluenceWait'].includes(e.reason));
/** What the log says of a failure. Never the error itself, which would sign Jira out; nor its words, as they may have an address. */
const whyNot = (e) => `${e.name}${e.status ? ` ${e.status}` : ''}`;

/**
 * A tab's pictures, four read at a time.
 * @param find    pageFiles' or ticketFiles' finder
 * @param o.log   (line): why one couldn't be read
 * @param o.rest  { until }: before when nothing is asked for, as the sign-in was refused. The tabs share one, so that a text
 *                loaded anew doesn't ask it again; whoever has it ends the rest once there is another sign-in
 */
function createPictures(find, { log = () => {}, now = Date.now, rest = { until: 0 } } = {}) {
  let running = 0;
  const waiting = [];
  async function turn(job) {
    if (running < AT_ONCE) running++; else await new Promise((go) => waiting.push(go));   // the one that ends hands its place on
    try { return await job(); } finally { if (waiting.length) waiting.shift()(); else running--; }
  }
  async function read({ nameOnly, ...media }) {
    if (now() < rest.until) return { uri: null, again: true };
    let file = null;
    try {
      file = await find(media);
      const shown = file && !nameOnly && isPicture(file) && !(file.size > MAX);
      return { uri: shown ? dataUri(await file.read(MAX)) : null, name: file ? file.name : undefined };
    } catch (e) {
      const answer = { uri: null, name: file ? file.name : undefined };
      if (e.name === 'TooBig') return answer;
      if (refused(e)) rest.until = now() + REFUSED_MS;
      log(`a picture couldn't be read: ${whyNot(e)}`);
      return { ...answer, again: true };
    }
  }
  return {
    /**
     * @param media { id, name, collection } as the text has it; nameOnly: only the name of its file is wanted
     * @returns { uri, name, again }: the picture as a data URI, or null when the tab can't show it; its file's name, where
     *          the file was found; and `again` when it failed for now, and may be asked for again. Never rejects.
     */
    get: (media) => turn(() => read(media)),
  };
}

module.exports = { createPictures, pageFiles, ticketFiles, whyNot };
