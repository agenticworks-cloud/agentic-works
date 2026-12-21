#!/usr/bin/env python3
"""activity-bar.py: the activity bar's icons in VS Code's own state, by a company file's names (note 137).

Usage: python3 -I activity-bar.py read <state.vscdb>
  Prints a JSON list of the icons the activity bar shows, in their order, by the names a company file's activityBar
  uses (explorer, search, ai, ...); or null when the database, or its activity-bar entry, is missing or unreadable.
  Opens the database read-only, and never makes one.

Usage: python3 -I activity-bar.py apply <state.vscdb> <wanted-json> --after-pid <pid> [--lock <file>]
                                         [--expect <shown-json>]
  Waits for process <pid> (VS Code's main process) to exit, polling each second and giving up after 24 hours, then
  rewrites the activity bar so the wanted icons (a JSON list of names) show in that order and the rest of ACTIVITY_BAR
  is hidden; other extensions' icons are left as they are. VS Code keeps this database in memory and writes it back
  when it exits, so a write while it runs would be lost. One transaction; a database busy a few times over, missing,
  or not VS Code's is left alone, quietly. With --expect (the shown icons as read when the helper was started), a bar
  that shows otherwise by then is the person's change and is kept: nothing is written. With --lock, the lock file,
  when it still names this helper's pid, is removed once written, or marked {"skipped": true, "found": [...]} when
  the person's change was kept (Agentic Works writes it, to keep one helper waiting at a time, and reads the mark at
  the next start: src/companyChoices.js).

VS Code keeps the activity bar under PINNED_KEY in state.vscdb's ItemTable, as installer/agentic-works-install-helper's
layout_entry writes it: a JSON list of {id, pinned, visible, order}. An icon shows when it is pinned and VS Code has it
(visible not false). Icons of other extensions have no name here and are left out.

Runs on Python 3.6, stdlib only, as the installer does; ACTIVITY_BAR is a copy of the installer's table (it is a
standalone file this can't import), and test/activityBar.test.js checks the two copies match.
"""

import json
import os
import re
import sqlite3
import sys
import time
from urllib.parse import quote

PINNED_KEY = "workbench.activity.pinnedViewlets2"
# A company file's activityBar names its icons by these names. A list of pairs, as 3.6's dicts keep no order.
ACTIVITY_BAR = [
    ("explorer", "workbench.view.explorer"),
    ("search", "workbench.view.search"),
    ("scm", "workbench.view.scm"),
    ("debug", "workbench.view.debug"),
    ("testing", "workbench.view.testing"),
    ("extensions", "workbench.view.extensions"),
    ("ai", "workbench.view.extension.perch"),
    ("teams", "workbench.view.extension.chirp"),
    ("email", "workbench.view.extension.pigeon"),
    ("jira", "workbench.view.extension.jay"),
    ("repos", "workbench.view.extension.gannet"),
]


def shown(entries):
    """The names of the shown icons, in order: by `order`, then (no order) by their place in the list."""
    names = dict((vid, name) for name, vid in ACTIVITY_BAR)
    rows = []
    for i, e in enumerate(entries):
        if not isinstance(e, dict):
            continue
        name = names.get(e.get("id"))
        if name is None or e.get("pinned") is not True or e.get("visible") is False:
            continue
        order = e.get("order")
        has_order = isinstance(order, int) and not isinstance(order, bool)
        rows.append((0 if has_order else 1, order if has_order else 0, i, name))
    rows.sort()
    out = []
    for row in rows:
        if row[3] not in out:
            out.append(row[3])
    return out


def read(db):
    """The shown icons' names, or None."""
    if not os.path.isfile(db):
        return None
    uri = "file:" + quote(db, safe="/") + "?mode=ro"  # quoted: a ? or # in the path would end it
    try:
        con = sqlite3.connect(uri, uri=True, timeout=2)
        try:
            row = con.execute("SELECT value FROM ItemTable WHERE key = ?", (PINNED_KEY,)).fetchone()
        finally:
            con.close()
    except sqlite3.Error:
        return None
    if row is None:
        return None
    value = row[0]
    if isinstance(value, bytes):
        try:
            value = value.decode("utf-8")
        except UnicodeDecodeError:
            return None
    try:
        entries = json.loads(value)
    except (TypeError, ValueError):
        return None
    if not isinstance(entries, list):
        return None
    return shown(entries)


def layout(existing, wanted):
    """The new PINNED_KEY list, as the installer's layout_entry makes it: the wanted icons pinned in order, the rest of
    ACTIVITY_BAR hidden, other extensions' entries kept."""
    known = dict(ACTIVITY_BAR)
    shown = []
    for name in wanted:
        if name in known and known[name] not in shown:
            shown.append(known[name])
    hidden = [vid for _, vid in ACTIVITY_BAR if vid not in shown]
    entry = [{"id": vid, "pinned": True, "visible": True, "order": i} for i, vid in enumerate(shown)]
    entry += [{"id": vid, "pinned": False, "visible": False} for vid in hidden]
    managed = set(shown) | set(hidden)
    entry += [e for e in existing if not (isinstance(e, dict) and e.get("id") in managed)]
    return entry


def write(db, wanted, expect=None, tries=5, pause=1.0):
    """The wanted icons into the database, in one transaction: ("written", None). With expect (the shown icons'
    names as Agentic Works read them at start), a bar that shows otherwise now is the person's change, made while this
    helper waited, and is kept: ("skipped", the names shown). Compared by name, so VS Code writing the same bar in
    another form is no change. A busy database is tried again a few times; one busy throughout, a missing one (never
    made here), or one that isn't VS Code's: (None, None)."""
    if not os.path.isfile(db):
        return None, None
    for attempt in range(tries):
        try:
            con = sqlite3.connect(db, timeout=5, isolation_level=None)
        except sqlite3.Error:
            return None, None
        try:
            con.execute("BEGIN IMMEDIATE")
            row = con.execute("SELECT value FROM ItemTable WHERE key = ?", (PINNED_KEY,)).fetchone()
            existing = None
            if row is not None:
                value = row[0]
                if isinstance(value, bytes):
                    value = value.decode("utf-8", "replace")
                try:
                    existing = json.loads(value)
                except (TypeError, ValueError):
                    existing = None
            if not isinstance(existing, list):
                existing = None
            if expect is not None:
                found = shown(existing) if existing is not None else None
                if found != expect:
                    return "skipped", found  # the close below rolls the transaction back
            value = json.dumps(layout(existing or [], wanted))
            if row is None:
                con.execute("INSERT INTO ItemTable (key, value) VALUES (?, ?)", (PINNED_KEY, value))
            else:
                con.execute("UPDATE ItemTable SET value = ? WHERE key = ?", (value, PINNED_KEY))
            con.execute("COMMIT")
            return "written", None
        except sqlite3.OperationalError as err:
            text = str(err).lower()
            if "locked" not in text and "busy" not in text:
                return None, None  # no ItemTable: not VS Code's database
        except sqlite3.Error:
            return None, None
        finally:
            con.close()  # an open transaction is rolled back
        if attempt + 1 < tries:
            time.sleep(pause)
    return None, None


def alive(pid):
    """True while process pid runs (POSIX: signal 0 only asks)."""
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True  # another user's
    except OSError:
        return False
    return True


def own_lock(lock):
    """The lock's content when it still names this helper, else None."""
    try:
        with open(lock, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) and data.get("pid") == os.getpid() else None


def drop_lock(lock):
    """The lock file removed when it still names this helper."""
    if own_lock(lock) is not None:
        try:
            os.remove(lock)
        except OSError:
            pass


def mark_skipped(lock, found):
    """The lock, still this helper's, marked: the write was skipped, the person having changed the bar to `found`.
    Mode 0600, written to a temp file and renamed in; Agentic Works reads it at the next start."""
    data = own_lock(lock)
    if data is None:
        return
    data["skipped"] = True
    data["found"] = found
    tmp = "%s.%d.tmp" % (lock, os.getpid())
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(json.dumps(data) + "\n")
        os.chmod(tmp, 0o600)
        os.rename(tmp, lock)
    except OSError:
        try:
            os.remove(tmp)
        except OSError:
            pass


def apply(db, wanted, after_pid, lock=None, expect=None, poll=1.0, limit=24 * 3600):
    if os.name == "nt":
        return 0  # os.kill(pid, 0) would stop the process there, not ask after it
    start = time.time()
    while alive(after_pid):
        if time.time() - start > limit:
            return 0  # the lock is left: Agentic Works takes the bar as not yet written
        time.sleep(poll)
    status, found = write(db, wanted, expect)
    if lock and status == "written":
        drop_lock(lock)
    elif lock and status == "skipped":
        mark_skipped(lock, found)
    return 0


def names(text):
    """A JSON list of strings, or None."""
    try:
        value = json.loads(text)
    except ValueError:
        return None
    if not isinstance(value, list) or not all(isinstance(x, str) for x in value):
        return None
    return value


def parse_apply(args):
    """(db, wanted, pid, lock, expect) from apply's arguments, or None."""
    if len(args) < 4 or len(args) % 2:
        return None
    db, wanted = args[0], names(args[1])
    flags = {}
    for i in range(2, len(args), 2):
        if args[i] not in ("--after-pid", "--lock", "--expect") or args[i] in flags:
            return None
        flags[args[i]] = args[i + 1]
    pid_text = flags.get("--after-pid")
    if wanted is None or pid_text is None:
        return None
    if not re.fullmatch(r"[1-9][0-9]{0,9}", pid_text) or int(pid_text) >= 2 ** 31:
        return None  # plain digits: 0 or less would name a group of processes
    expect = None
    if "--expect" in flags:
        expect = names(flags["--expect"])
        if expect is None:
            return None
    return db, wanted, int(pid_text), flags.get("--lock"), expect


USAGE = ("usage: activity-bar.py read <state.vscdb>\n"
         "       activity-bar.py apply <state.vscdb> <wanted-json> --after-pid <pid> [--lock <file>]"
         " [--expect <shown-json>]\n")


def main(argv):
    if len(argv) == 3 and argv[1] == "read":
        sys.stdout.write(json.dumps(read(argv[2])) + "\n")
        return 0
    if len(argv) >= 2 and argv[1] == "apply":
        parsed = parse_apply(argv[2:])
        if parsed is not None:
            return apply(*parsed)
    sys.stderr.write(USAGE)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
