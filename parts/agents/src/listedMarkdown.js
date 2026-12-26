// A Markdown file opened from the side bar's lists (a skill, a rule, an agent, a command): rendered, as Agentic Works
// opens any `.md` file, until the user switches one of them to its text. That is kept, for all of them and in every
// window, until one is switched back (docs/notes/105-markdown.md). No VS Code dependency.
//
// The switch is read from the tabs and not from the word Edit, so VS Code's own icon and its key count too. VS Code
// tells of one, in the same tab to the eye, as three steps: the file's other editor opens, it comes to the front, the
// one before closes. A file opened as text over its rendered page closes the page first, so that is no
// switch; nor is a page closed by the user with the file's text open beside it, which was opened longer ago.

const KEY = 'agents.listedMarkdownAsText';   // globalState: true once switched to text; not there while rendered
const PAGE = 'vscode.markdown.preview.editor';
const SWITCH_MS = 1000;   // the most between the other editor's opening and the first one's closing, in one switch

/** The file a tab shows and how, 'page' or 'text'; null for a comparison, another editor, or a tab of no file. */
function shows(tab) {
  const i = tab && tab.input;
  if (!i || !i.uri || i.notebookType) return null;
  const how = !i.viewType ? 'text' : i.viewType === PAGE ? 'page' : '';
  return how ? { file: i.uri.toString(), how } : null;
}

class ListedMarkdown {
  /**
   * @param {object} o
   * @param {{get: Function, update: Function}} o.store  globalState
   * @param {() => Array} o.groups  the window's editor groups, as VS Code has them now
   * @param {(uri: object, viewColumn: number) => Promise} o.rendered  opens a file in the editor VS Code picks for it
   * @param {(uri: object, viewColumn: number) => Promise} o.text  opens it in the text editor
   * @param {() => number} [o.now]  the clock
   */
  constructor({ store, groups, rendered, text, now = Date.now }) {
    Object.assign(this, { store, groups, rendered, text, now });
    this.last = new Map();     // a listed file: the tab it was last opened in, { how, group, at }
    this.opened = new Set();   // the files opened from the lists in this window: only a switch of one of them is kept
  }

  /** Whether a path is a file Agentic Works' default opens rendered: `.md`, in any case. */
  static is(path) { return /\.md$/i.test(path); }

  async open(uri, viewColumn) {
    this.opened.add(uri.toString());
    await (this.store.get(KEY) ? this.text : this.rendered)(uri, viewColumn);
  }

  /** VS Code's onDidChangeTabs: a listed file's tab closed, its other editor just opened in that group and in front. */
  tabsChanged(e) {
    for (const t of (e && e.opened) || []) {
      const s = shows(t);
      if (!s || !this.opened.has(s.file)) continue;
      this.last.set(s.file, { how: s.how, group: t.group.viewColumn, at: this.now() });
    }
    for (const t of (e && e.closed) || []) {
      const was = shows(t), other = was && this.last.get(was.file);
      if (!other || other.group !== t.group.viewColumn || other.how === was.how) continue;
      if (this.now() - other.at > SWITCH_MS) continue;
      const g = this.groups().find((x) => x.viewColumn === other.group);
      const front = shows(g && g.tabs.find((x) => x.isActive));
      if (front && front.file === was.file && front.how === other.how) {
        this.store.update(KEY, other.how === 'text' ? true : undefined);
      }
    }
  }
}

module.exports = { ListedMarkdown, KEY };
