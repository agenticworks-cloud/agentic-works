'use strict';
// A meeting's invitation, for the card a click opens (note 313, "A meeting without a chat"): who is invited, and its
// words with the links in them. Asked for text, Microsoft writes a link after its words: "Agenda<https://…>".
const { unwrapSafeLinks } = require('./jiraLinks');

const NAMES = 20;        // people named; of the rest, how many
const LINK_CHARS = 60;   // shown of an address written out
const ANSWERS = { accepted: 'accepted', tentativelyAccepted: 'tentative', declined: 'declined' };
const LINK = /(https?:\/\/[^\s<>]+)?<(https?:\/\/[^<>\n]+)>|https?:\/\/[^\s<>]+/gi;

const emailOf = (x) => (x && x.emailAddress) || {};

/** The people asked, each with the answer Microsoft gives (others' answers go to the organizer alone). The rooms and
 *  the organizer are left out: the card has lines for them. */
function invitedOf({ attendees, organizer }) {
  const host = String(emailOf(organizer).address || '').toLowerCase();
  const people = (attendees || []).filter((a) => a.type !== 'resource' && !(host && String(emailOf(a).address).toLowerCase() === host));
  const names = people.slice(0, NAMES).map((a) => {
    const { name, address } = emailOf(a), answer = ANSWERS[a.status && a.status.response];
    return (name || address || '') + (answer ? ` (${answer})` : '');
  });
  return names.join(', ') + (people.length > NAMES ? ` and ${people.length - NAMES} more` : '');
}

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
/** Where a link goes in the end, behind Microsoft's check of links in mail, when that is a place. */
const behind = (url) => { const real = unwrapSafeLinks(url); return hostOf(real) ? real : url; };
const shown = (url) => { const s = url.replace(/^https?:\/\//i, ''); return s.length > LINK_CHARS ? `${s.slice(0, LINK_CHARS)}…` : s; };

/**
 * An invitation's words as the page draws them: strings, and links as { text, url, to }. `to` is where one goes in the
 * end; a link on some words has that place's name after them, "Agenda (example.com)", so it's known before the click.
 */
function wordsOf(content) {
  // without its pictures, its mail and phone links (their words are enough) and the lines drawn across, long for a card
  const all = String(content || '').replace(/\r\n?/g, '\n')
    .replace(/\[cid:[^\]\n]*\]/gi, '').replace(/<(?:mailto|tel):[^<>\n]*>/gi, '').replace(/^[ \t]*[_=*-]{10,}[ \t]*$/gm, '')
    .replace(/[ \t\u00a0]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  const out = [];
  const say = (x) => { if (typeof x === 'string' && typeof out.at(-1) === 'string') out.push(out.pop() + x); else if (x) out.push(x); };
  const link = (text, url) => say({ text, url, to: behind(url) });
  let at = 0;
  for (const hit of all.matchAll(LINK)) {
    const [whole, written, target] = hit;
    say(all.slice(at, hit.index)); at = hit.index + whole.length;
    if (!target) {
      const url = whole.replace(/[.,;:!?'")\]]+$/, '');   // the sentence's, not the address's
      if (hostOf(url)) link(shown(behind(url)), url); else say(url);
      say(whole.slice(url.length));
    } else if (written && hostOf(behind(written)) === hostOf(behind(target))) link(shown(behind(written)), target);
    else {
      say(written || '');
      say(typeof out.at(-1) === 'string' && /\S$/.test(out.at(-1)) ? ' (' : '(');
      link(hostOf(behind(target)) || shown(target), target);
      say(')');
    }
  }
  say(all.slice(at));
  return out;
}

/** @returns {{ invited: string, words: (string|{ text: string, url: string, to: string })[] }} */
async function readInvitation(g, id) {
  const event = (await g.get(`/me/events/${encodeURIComponent(id)}?$select=body,attendees,organizer`, { text: true })) || {};
  return { invited: invitedOf(event), words: wordsOf(event.body && event.body.content) };
}

module.exports = { readInvitation };
