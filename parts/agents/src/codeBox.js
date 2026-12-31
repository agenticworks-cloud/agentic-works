'use strict';
// The box at the top of the window that asks for the code a sign-in's page ends with (note 230, "A sign-in in a browser
// window"): VS Code's own input box, for a sign-in from a tab, the Connections page or VS Code's walkthrough. Get started
// asks in its own step instead (extension.js, startedPlace). The code goes to the sign-in that asks for it, nowhere else.

/** How many characters `a` and `b` begin with alike. */
const alike = (a, b) => { const n = a.findIndex((c, i) => c !== b[i]); return n < 0 ? a.length : n; };

/** Whether `now` came of `was` by a paste: more than one character new at once, between what the two begin and end with. */
function pasted(was, now) {
  const a = [...was], b = [...now], start = alike(a, b), end = alike(a.slice(start).reverse(), b.reverse());
  return b.length - start - end > 1;
}

/**
 * A place that asks for a sign-in's code (meterHost, watchCode): this box. `where` and `finish` name it in a sentence.
 * `open(ask)` shows it; `state` 'checking' while a code is checked, 'wanted' when another is asked for; `show` brings it
 * back; `close` once the sign-in is over. Enter gives its text, and so does a paste by itself. Hidden (Esc, or another
 * box in its place, which VS Code doesn't tell apart), it cancels the sign-in, as closing a terminal would: not while
 * VS Code is still `opening` the page, as what it asks about the site first may take this box's place.
 * @param {{ vscode: object }} o
 * ask: { email?: string, give(text: string): Promise<{ ok?: true, text?: string }>, copyLink(): Promise<void>, cancel(): void,
 *   opening(): boolean }
 */
function codeBox({ vscode }) {
  let box = null, ask = null, was;
  const give = async () => {
    const { text } = await ask.give(box.value);
    if (!box || !text) return;   // taken, or the sign-in over meanwhile
    box.validationMessage = text;
    box.valueSelection = [0, box.value.length];   // the next paste takes its place
  };
  const copyLink = () => ask.copyLink().then(
    () => vscode.window.showInformationMessage('Perch: the sign-in\'s link is copied.'),
    (e) => vscode.window.showWarningMessage(`Perch: the sign-in's link couldn't be copied: ${(e && e.message) || e}`));
  return {
    where: 'in the box at the top of the window',
    finish: 'Finish it or close it',
    open(asked) {
      ask = asked;
      box = vscode.window.createInputBox();
      was = box.value;
      box.title = 'Claude sign-in';
      box.prompt = `Sign in on the page that opened${ask.email ? `, as ${ask.email}` : ''}. It ends with a code: copy it and paste it here.`;
      box.ignoreFocusOut = true;   // it stays while the page is in front
      box.buttons = [{ iconPath: new vscode.ThemeIcon('link'), tooltip: 'Copy the link' }];
      box.onDidChangeValue((now) => {
        const whole = pasted(was, now);
        was = now;
        box.validationMessage = '';
        if (whole) give();
      });
      box.onDidAccept(give);
      box.onDidTriggerButton(copyLink);
      box.onDidHide(() => { if (box && !ask.opening()) ask.cancel(); });
      box.show();
    },
    show() { box.show(); },
    state(is) { box.busy = is === 'checking'; },
    close() { const b = box; box = null; b.dispose(); },   // hidden by this, it cancels nothing
  };
}

module.exports = { codeBox };
