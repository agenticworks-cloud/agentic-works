'use strict';
// What the keeper (keeper.js) goes by (docs/notes/140-sign-ins.kept-in-vs-code.md, "How it works"): the records, which
// tell its other windows and the next start what they have to know, and the rules, which say what to do with what is
// found, and when to try again. The steps, and their order, are the keeper's: nothing here waits, or changes a sign-in.
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { fileKey, endsAt, signedOutForm } = require('./keptFile');

const RENEW_LEFT_MS = 600e3;
const REFUSED_MS = 60e3;   // a token that was refused before its time isn't renewed again sooner
// The seconds from a try that failed until the next one is due; the last goes on. Each is 5 s less than what is to be
// between two tries: 10, 20 and 40 s, then 1, 2 and 5 minutes. A try begins with a look, which comes every 10 s, and
// fails a moment later, so a gap of 10 s would always end just after the next look. The first ones are short: a laptop
// may wake before its Wi-Fi, and a tool waits only 20 s for a new token
const GAPS = [5, 15, 35, 55, 115, 295];
const REFUSED_GAPS = [300, 600, 1200, 2400, 3600];   // here 10 s more are nothing

/**
 * The records: for each sign-in that is kept, or left alone, what its windows and the next start have to know, with
 * nothing secret in it: `{ file, id, retry: { why, step, at } | null, renewedAt, leftAlone: { start, why } | null }`,
 * `id` being the storage's when it was taken over. Other files may be in the folder; they are no records.
 */
function createRecords(dir) {
  const nameOf = (file) => `${fileKey(file)}.json`;
  // what a record lacks, as it is new or another version of this program wrote it
  const empty = { id: null, retry: null, renewedAt: 0, leftAlone: null };
  const parse = (name) => {
    try {
      const record = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      return nameOf(record.file) === name ? { ...empty, ...record } : null;
    } catch (e) {
      return null;   // not there, or no record
    }
  };
  const read = (file) => parse(nameOf(file));
  return {
    all() {
      let names;
      try { names = fs.readdirSync(dir); } catch (e) { return []; }
      return names.map(parse).filter(Boolean);
    },
    read,
    /** Changes the record, or makes it. Replaced whole, as other windows read it at any moment. */
    write(file, change) {
      const to = path.join(dir, nameOf(file));
      const record = { ...read(file), ...change, file };
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(`${to}.tmp`, JSON.stringify(record), { mode: 0o600 });
      fs.renameSync(`${to}.tmp`, to);
    },
    drop(file) {
      const to = path.join(dir, nameOf(file));
      fs.rmSync(to, { force: true });
      fs.rmSync(`${to}.tmp`, { force: true });   // left by a writing that failed
    },
  };
}

const gapOf = ({ why, step }) => {
  const gaps = why === 'refused' ? REFUSED_GAPS : GAPS;
  return gaps[Math.min(step, gaps.length - 1)] * 1e3;
};

/**
 * When to try again after a try that failed. `why`: `refused`, `unreachable` (the service), `file` (it couldn't be
 * written, or another program was still writing it: the storage may have a newer sign-in) or `clock` (a renewed token
 * had ended already, by this computer's clock). `step` counts the tries that ended the same way before it, so another
 * `why` starts at the first gap.
 */
function nextTry(retry, why, now) {
  const step = retry && retry.why === why ? retry.step + 1 : 0;
  return { why, step, at: now + gapOf({ why, step }) };
}

// Whether the next try is still to come. One further off than its own gap was set by a clock that has been set back
// since, and would hold the sign-in up for hours.
const waits = (retry, now) => Boolean(retry) && now < retry.at && retry.at - now <= gapOf(retry);

// Whether a sign-in's token has ended, or will within 10 minutes. One that doesn't say when counts as ended.
const isDue = (signIn, now) => endsAt(signIn) * 1000 - now <= RENEW_LEFT_MS;

// Whether a file has this very sign-in: whole, kept by anyone, or as a program that knows only some of its keys has
// written it back. A whole one is known by both its tokens, as a service may give the same hour's token again with a
// new long-lived one; the others have only the first to be known by. A kept one whose token was taken out, as the
// service refused it, is known by all the rest, if that says when it ends. A file that nobody keeps and that has no
// token is known by nothing: that is how a tool signs its user out.
const hasIt = ({ state, data }, signIn) => {
  if (!data) return false;   // it has gone, or can't be read
  if (data.access_token) {
    return data.access_token === signIn.access_token && (state !== 'whole' || data.refresh_token === signIn.refresh_token);
  }
  return state === 'kept' && endsAt(data) !== null && isDeepStrictEqual(signedOutForm(data), signedOutForm(signIn));
};

// Whether the sign-in stays in its file for as long as this start of VS Code lasts
const isLeftAlone = (record, start) => record !== null && record.leftAlone !== null && record.leftAlone.start === start;

/**
 * What to do with what is found: `nothing`, `takeOver`, `renew`, `putBack`, `drop` (the entry and the record go),
 * `rewritten` (the file has an hour's token alone: `putBack` where that is the entry's own or may be an older one, else
 * `drop`) or `lost` (kept by this storage as it was before it was reset).
 * @param {object} o
 *   found: readSignIn's; record: the file's, or null; id: the storage's, null while it isn't known to last; on: the
 *   switch; named: the company file names the file; start: VS Code's; now: in milliseconds; refused: the token the
 *   service refused a part before its time; byUser: the user asked, and waits for no gap
 */
function decide({ found, record, id, on, named, start, now, refused, byUser }) {
  if (id === null || found.state === 'unread') return 'nothing';
  const dropIfAny = record ? 'drop' : 'nothing';
  const wanted = on && named;
  if (found.state === 'whole' && wanted) return isLeftAlone(record, start) ? 'nothing' : 'takeOver';

  const retry = record && record.retry, early = waits(retry, now) && !byUser;
  const cantWrite = early && retry.why === 'file';
  if (found.state === 'bare' && record && found.data.access_token) return cantWrite ? 'nothing' : 'rewritten';
  if (found.state !== 'kept') return dropIfAny;

  const by = found.data.kept_by.id;
  // another install has a newer sign-in, unless it was this one before its storage was reset
  if (by !== id) return record && record.id === by ? 'lost' : dropIfAny;
  if (!wanted) return cantWrite ? 'nothing' : 'putBack';
  const token = found.data.access_token;
  const lately = record !== null && Math.abs(now - record.renewedAt) < REFUSED_MS;
  // `file`: the storage may have a newer sign-in than the file, whose own token says nothing of that
  const due = !token || isDue(found.data, now) || (token === refused && !lately) || (retry && retry.why === 'file');
  return due && !early ? 'renew' : 'nothing';
}

module.exports = { createRecords, nextTry, isDue, hasIt, isLeftAlone, decide };
