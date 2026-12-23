'use strict';
// Which of the Email view's states shows (docs/notes/320-email.design.md, "The view"): one word, decided in this order,
// set as the context key pigeon.state so each state's welcome line shows in package.json's viewsWelcome.
//   teamsOn   Teams is switched on (its part exists to offer the sign-in)
//   offered   Teams' sign-in is offered to Email right now
//   signedIn, mail   what the sign-in's state() says; mail is 'allowed' | 'notAsked' | 'unknown'
//   lost, refused, cantRead   Email's own flags: the login was lost, Allow mail failed, Microsoft answered 403
function viewState({ teamsOn, offered, signedIn, mail, lost, refused, cantRead }) {
  if (!teamsOn) return 'teamsOff';
  if (!offered) return 'waiting';
  if (!signedIn || lost) return 'signedOut';
  if (mail === 'notAsked') return refused ? 'mailRefused' : 'mailNotAllowed';
  if (cantRead) return 'cantRead';
  return 'ready';
}

module.exports = { viewState };
