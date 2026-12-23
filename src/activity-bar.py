#!/usr/bin/env python3
"""activity-bar.py: the activity bar's icons in VS Code's own state, by a company file's names (note 822).

Usage: python3 -I activity-bar.py read <User folder> <install id> [<seconds>]
  Prints {"db": <state.vscdb>, "bar": [...]} for one VS Code profile: its state database, and the icons on its
  activity bar, in their order, by the names a company file's activityBar uses (explorer, search, ai, ...). Each profile
  of a VS Code has a database of its own, and an extension is told of the default profile's folder whichever it runs
  in: the one meant is the one whose Agentic Works state holds this install id (src/companyChoices.js puts it there).
  VS Code writes its state a moment behind, so an id made at this start is not there yet: it is looked for during the
  seconds given (none: once), unless there is no database at all (a remote window, a browser). Prints null when none
  holds it, or when that one has no activity-bar entry, or an unreadable one. Opens the databases read-only, and never
  makes one.

Usage: python3 -I activity-bar.py apply <state.vscdb> <wanted-json> --after-pid <pid> [--lock <file>]
                                         [--expect <shown-json>]
  Waits for process <pid> (VS Code's main process) to exit, polling ten times a second, for 24 hours at most, then
  rewrites the activity bar so the wanted icons (a JSON list of names) show in that order and the rest of ACTIVITY_BAR
  is hidden; other extensions' icons are left as they are. VS Code keeps this database in memory and writes it back
  when it exits, so a write while it runs would be lost. One transaction; a database busy a few times over, missing,
  or not VS Code's is left alone, quietly. With --expect (the shown icons as read when the helper was started), a bar
  that shows otherwise by then is the person's change and is kept: nothing is written. With --lock, the lock file,
  when it still names this helper's pid, is removed once written, or marked {"skipped": true, "found": [...]} when
  the person's change was kept (Agentic Works writes it, to keep one helper waiting at a time, and reads the mark at
  the next start: src/companyChoices.js).

VS Code keeps the activity bar under PINNED_KEY in state.vscdb's ItemTable, as installer/agentic-works-install-helper's
layout_entry writes it: a JSON list of {id, pinned, visible, order}, in the bar's order. Hiding an icon unpins it, and
dragging one moves it in the list. The other two are VS Code's own notes, and not what the bar shows (read in its code,
and seen in a window, 1.148): `visible` is false of most icons that show, and `order` is where an icon new to the list
goes in. A pinned icon with nothing to show (a part that is off) is hidden by VS Code, and still counts: hiding it is
not the person's doing. Icons of other extensions have no name here and are left out.

Runs on Python 3.6, stdlib only, as the installer does; ACTIVITY_BAR is a copy of the installer's table (it is a
standalone file this can't import), and test/activityBar.test.js checks the two copies match.
"""

import glob
import json
import os
import re
import sqlite3
import sys
import time
from urllib.parse import quote

PINNED_KEY = "workbench.activity.pinnedViewlets2"
STATE_KEY = "agenticworks.agentic-works"  # Agentic Works' own state (its globalState), as VS Code keeps an extension's
INSTALL_ID_KEY = "agenticWorks.installId"  # in it, this install's id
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
    """The names of the icons on the bar, in its order: the pinned ones, in the list's own order."""
    names = dict((vid, name) for name, vid in ACTIVITY_BAR)
    out = []
    for e in entries:
        name = names.get(e.get("id")) if isinstance(e, dict) else None
        if name is not None and e.get("pinned") is True and name not in out:
            out.append(name)
    return out


def saved(db, key):
    """The JSON value VS Code saved under key in a state database, or None."""
    uri = "file:" + quote(db, safe="/") + "?mode=ro"  # quoted: a ? or # in the path would end it
    try:
        con = sqlite3.connect(uri, uri=True, timeout=2)
        try:
            row = con.execute("SELECT value FROM ItemTable WHERE key = ?", (key,)).fetchone()
        finally:
            con.close()
        value = row[0] if row is not None else None
        return json.loads(value.decode("utf-8") if isinstance(value, bytes) else value)
    except (sqlite3.Error, TypeError, ValueError):  # no such row, or not JSON
        return None


def databases(user):
    """The state databases of a VS Code's User folder: its default profile's, then each other profile's."""
    others = os.path.join(glob.escape(user), "profiles", "*", "globalStorage", "state.vscdb")
    return [os.path.join(user, "globalStorage", "state.vscdb")] + sorted(glob.glob(others))


def read(user, install_id, seconds=0):
    """{"db", "bar"}: the state database of the profile this install is in, and its icons' names; or None. An id no
    database holds yet is looked for during `seconds`: with it on disk, the icons VS Code has by then are too."""
    end = time.monotonic() + seconds
    while True:
        there = [db for db in databases(user) if os.path.isfile(db)]
        for db in there:
            state = saved(db, STATE_KEY)
            if isinstance(state, dict) and state.get(INSTALL_ID_KEY) == install_id:
                entries = saved(db, PINNED_KEY)
                return {"db": db, "bar": shown(entries)} if isinstance(entries, list) else None
        if not there or time.monotonic() >= end:
            return None
        time.sleep(0.1)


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


def apply(db, wanted, after_pid, lock=None, expect=None, poll=0.1, limit=24 * 3600):
    """The write, once the process has exited. Asked after every tenth of a second: VS Code started again at once, as a
    restart to update it does, reads its icons some 0.3 s after the old one's end, and a write after that shows only
    from the start after it."""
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


USAGE = ("usage: activity-bar.py read <User folder> <install id> [<seconds>]\n"
         "       activity-bar.py apply <state.vscdb> <wanted-json> --after-pid <pid> [--lock <file>]"
         " [--expect <shown-json>]\n")


def main(argv):
    if len(argv) in (4, 5) and argv[1] == "read":
        seconds = argv[4] if len(argv) == 5 else "0"
        if re.fullmatch(r"[0-9]+", seconds):
            sys.stdout.write(json.dumps(read(argv[2], argv[3], int(seconds))) + "\n")
            return 0
    if len(argv) >= 2 and argv[1] == "apply":
        parsed = parse_apply(argv[2:])
        if parsed is not None:
            return apply(*parsed)
    sys.stderr.write(USAGE)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
