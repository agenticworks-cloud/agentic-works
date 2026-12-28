'use strict';
// A company tool's sign-in file (docs/notes/140-sign-ins.kept-in-vs-code.md): a JSON object with an hour's token,
// access_token, and a long-lived one, refresh_token. Kept, the long-lived one is in VS Code's storage and the file has
// kept_by: { app, id } in its place. Other programs read and write the file at any moment, so it is replaced whole and
// never edited. Nothing here logs: what is in the file is a sign-in.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isToken = (v) => typeof v === 'string' && v !== '';

/** Whether this is a sign-in with both its tokens. */
const hasBoth = (data) => isObject(data) && isToken(data.access_token) && isToken(data.refresh_token);

/** A short name for a sign-in's file: the first 16 hex digits of the SHA-256 of its path. */
const fileKey = (file) => crypto.createHash('sha256').update(path.resolve(file)).digest('hex').slice(0, 16);

const stateOf = (data) => {
  if (hasBoth(data)) return 'whole';
  return isObject(data.kept_by) && isToken(data.kept_by.id) ? 'kept' : 'bare';
};

/**
 * { state, text, data }. text is the file's exact text, for telling later whether it is still what was read. A state of
 * 'gone' (no file) or 'unread' (it can't be read, or is no JSON object) has neither.
 */
function readSignIn(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const data = JSON.parse(text);
    if (isObject(data)) return { state: stateOf(data), text, data };
  } catch (e) {
    // only ENOENT says the user signed out: anything else may be a file another program is in the middle of
    if (e.code === 'ENOENT') return { state: 'gone', text: null, data: null };
  }
  return { state: 'unread', text: null, data: null };
}

const jwtExp = (token) => {
  try {
    const parts = token.split('.');
    return parts.length === 3 ? JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).exp : null;
  } catch (e) {
    return null;
  }
};

/** When the hour's token ends, in seconds since 1970; null when the sign-in doesn't say. */
function endsAt(signIn) {
  if (!isObject(signIn)) return null;
  const at = signIn.expires_at;
  // 1e11 and over is milliseconds, which some tool may write: the token's own end is used then
  if (Number.isFinite(at) && at < 1e11) return at;
  const exp = jwtExp(signIn.access_token);
  return Number.isFinite(exp) ? exp : null;
}

// The forms: new objects, with every other key as it was and in its order.
const without = (data, ...keys) => Object.fromEntries(Object.entries(data).filter(([k]) => !keys.includes(k)));
const wholeOf = (data) => without(data, 'kept_by');
const refusedForm = (data) => without(data, 'access_token', 'refresh_token');
const signedOutForm = (data) => without(data, 'access_token', 'refresh_token', 'kept_by');

/** The kept form: kept_by where refresh_token was. */
function keptForm(signIn, { app, id }) {
  const entries = Object.entries(wholeOf(signIn)).map(([k, v]) => (k === 'refresh_token' ? ['kept_by', { app, id }] : [k, v]));
  return Object.fromEntries(entries);
}

// whether the file still has this text; false when it has gone, and any other failure to read it throws
const stillHas = (file, text) => {
  try {
    return fs.readFileSync(file, 'utf8') === text;
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
};

// The new file, as long as it is beside the old one. It always has the same name, so that one a crash left there goes
// with the next writing, or by dropLeftover().
const newFileOf = (real) => path.join(path.dirname(real), `.${path.basename(real)}.keeper.tmp`);

/**
 * Replaces the file's content with `data` and returns the new text. The new file is written beside the old one, mode
 * 600, flushed and renamed over it, so a reader sees one or the other, whole. `was` is the text the caller read: when
 * the file no longer has it just before the rename, nothing is changed and the answer is null, as a new sign-in has
 * come, or the user has signed the tool out by deleting it. Throws when it can't write, with the old file as it was.
 */
function replaceFile(file, data, was) {
  let real;
  try {
    real = fs.realpathSync(file);   // a link stays a link
  } catch (e) {
    if (e.code === 'ENOENT') return null;   // it has gone, or the file its link leads to
    throw e;
  }
  const tmp = newFileOf(real);
  const text = JSON.stringify(data, null, 2) + '\n';
  fs.rmSync(tmp, { force: true });
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try {
      fs.fchmodSync(fd, 0o600);   // whatever the umask
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // through the path that was given, so that a link changed or deleted meanwhile is seen too
    if (!stillHas(file, was)) {
      fs.rmSync(tmp, { force: true });
      return null;
    }
    fs.renameSync(tmp, real);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch (_) { /* the next writing removes it; e says what went wrong */ }
    throw e;
  }
  return text;
}

/**
 * Removes what a crash left of a writing: the new file, which may have the whole sign-in in it. This is for a file that
 * isn't kept any more, as no next writing removes it there. A link is followed as long as it leads to a file; else the
 * path counts as it is given. Never throws: what is in a folder that can't be written is nothing we could remove.
 */
function dropLeftover(file) {
  let real = file;
  try { real = fs.realpathSync(file); } catch (e) { /* the file has gone itself */ }
  try { fs.rmSync(newFileOf(real)); } catch (e) { /* none is there, or it can't be removed */ }
}

module.exports = { fileKey, readSignIn, hasBoth, endsAt, wholeOf, keptForm, refusedForm, signedOutForm, replaceFile, dropLeftover };
