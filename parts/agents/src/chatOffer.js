'use strict';
// The to-do that is offered under a chat's last answer (note 290), from the end of the turn until the user's next message
// or the ×. todoOffer.js has what a small model is asked about the answer, and what it says. Each chat has one of these.
const TodoOffer = require('./todoOffer');

const KEPT = 10;   // of the to-dos that the user added or closed in the chat, the question names the last so many

/**
 * @param isOn() whether the chat's answers are read for this. ask(question) the small model's answer, { ok, out, why }.
 *   add(todo) puts { text, alert } on the list; throws where that can't be kept. changed() view() is another now.
 *   log(line) never a to-do's words. zone() the user's time zone, as far as it is known.
 */
function createChatOffer({ isOn, ask, add, changed, log, now = Date.now, zone }) {
  const settled = [];                     // what the user added or closed here, which isn't offered again
  let offer = null, due = 0, asks = 0;    // the offer; when it alerts, once it is on the list; the questions asked
  const settle = () => { settled.push(offer.text); if (settled.length > KEPT) settled.shift(); };

  /**
   * A turn is over, and this was its answer. Nothing waits for what it leads to, and it never throws. An offer that is
   * there stays unless this makes another: the turn may have begun by itself, for work in the background.
   */
  async function ended(answer) {
    try {
      const came = { at: now(), zone: zone() }, text = TodoOffer.endOf(answer);
      if (!isOn() || !TodoOffer.mayLeave(text, came)) return;
      const mine = ++asks, got = await ask(TodoOffer.question(text, came, settled));
      if (mine !== asks || !isOn()) { log(`not taken: ${isOn() ? 'it came too late' : 'switched off or closed meanwhile'}`); return; }
      const { offer: one, none } = got.ok ? TodoOffer.answered(got.out, came, settled) : { none: got.why };
      log(one ? `offered, ${one.said[0]}` : `none: ${none}`);
      if (one) { offer = one; due = 0; changed(); }
    } catch (e) { log(`none: ${String((e && e.message) || e)}`); }
  }
  /** The user has sent a message. */
  function clear() { asks++; if (offer) { offer = null; changed(); } }
  /** Whether a click was on this offer, by its words: another may have taken its place as the click was on its way. */
  const clicked = (text) => !!offer && offer.text === text;
  /**
   * The click on the offer that reads `text`, in a page in that time zone: on the list, with its alert set. Throws where
   * that can't be kept: the offer stays.
   */
  function take(text, there) {
    if (!clicked(text) || due) return;
    const alert = TodoOffer.alertOf(offer, { at: now(), zone: there });
    add({ text, alert });
    settle(); due = alert.due; changed();
  }
  /** Its ×. */
  function drop(text) { if (!clicked(text)) return; if (!due) settle(); offer = null; changed(); }
  /** What the page shows: { text }, with `due` once it is on the list, or null. */
  const view = () => (offer && isOn() ? { text: offer.text, ...(due && { due }) } : null);

  return { ended, clear, take, drop, view };
}

module.exports = { createChatOffer };
