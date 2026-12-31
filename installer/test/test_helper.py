"""Tests for installer/agentic-works-install-helper: VS Code settings merge and activity-bar layout.

Python 3.6-safe, as the helper is: test_install.TestPython36 runs this file under 3.6."""

import contextlib
import os
import subprocess
import sys
import io
import json
import shutil
import socket
import sqlite3
import tempfile
import threading
import time
import unittest
from importlib.machinery import SourceFileLoader
import importlib.util
from pathlib import Path
from typing import List, Optional, Tuple
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / "agentic-works-install-helper"
KEY = "workbench.activity.pinnedViewlets2"
MARKER = "agenticWorks.installer.layoutWritten"
SHOWN = [
    "workbench.view.explorer",
    "workbench.view.search",
    "workbench.view.extensions",
    "workbench.view.extension.perch",
    "workbench.view.extension.chirp",
    "workbench.view.extension.pigeon",
    "workbench.view.extension.jay",
]
HIDDEN = [
    "workbench.view.scm",
    "workbench.view.debug",
    "workbench.view.testing",
    "workbench.view.extension.claude-sidebar",
    "workbench.view.extension.claude-sessions-sidebar",
]


def _load_script():
    loader = SourceFileLoader("agentic_works_install_helper", str(SCRIPT))
    spec = importlib.util.spec_from_loader("agentic_works_install_helper", loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


class _Case(unittest.TestCase):
    def setUp(self) -> None:
        self.h = _load_script()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.user = self.tmp / "User"
        self.exts = self.tmp / "extensions"
        self.company = self.tmp / "company" / "company.json"  # none unless a test writes it: never the developer's own
        self.home = self.tmp / "home"  # what Agentic Works keeps there (own-choices/): never the developer's own
        env = mock.patch.dict(
            "os.environ",
            {"AGENTIC_WORKS_VSCODE_USER_DIR": str(self.user), "AGENTIC_WORKS_VSCODE_EXTENSIONS_DIR": str(self.exts),
             "AGENTIC_WORKS_COMPANY_FILE": str(self.company), "HOME": str(self.home)},
        )
        env.start()
        self.addCleanup(env.stop)

    def run_cli(self, *argv: str) -> Tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = self.h.main(list(argv))
        return code, out.getvalue()

    def note_choices(self, data: object, install: str = "") -> Path:
        """What Agentic Works keeps of the person's own choices, in the test's home (note 822): an install's record, by
        its id (since 1.1.55), or else the one record of 1.1.51 to 1.1.54."""
        kept = self.home / ".config" / "agentic-works"
        noted = kept / "own-choices" / f"{install}.json" if install else kept / "own-choices.json"
        noted.parent.mkdir(parents=True, exist_ok=True)
        noted.write_text(json.dumps(data))
        return noted


class SettingsTests(_Case):
    RECORD = Path("globalStorage", "agenticworks.agentic-works", "installer.json")  # what the helper keeps, in User

    def settings(self) -> dict:
        return json.loads((self.user / "settings.json").read_text())

    def put_back(self, *keys: str) -> dict:
        """Settings put back to VS Code's default, from a menu or in the Settings editor: VS Code takes the key out of
        the file rather than write the default (read in 1.148's updateValue, 2026-12-23). Returns what is left."""
        left = {k: v for k, v in self.settings().items() if k not in keys}
        (self.user / "settings.json").write_text(json.dumps(left))
        return left

    def test_settings_written_on_empty(self) -> None:
        code, _ = self.run_cli("vscode-settings")
        self.assertEqual(code, 0)
        self.assertEqual(
            json.loads((self.user / "settings.json").read_text()),
            {
                "chat.disableAIFeatures": True,
                "workbench.startupEditor": "none",
                "workbench.secondarySideBar.defaultVisibility": "hidden",
                "workbench.activityBar.location": "top",
                "workbench.editor.enablePreview": False,
                "workbench.editor.closeEmptyGroups": False,
                "workbench.statusBar.visible": False,
                "workbench.layoutControl.enabled": False,
                "workbench.editor.doubleClickTabToToggleEditorGroupSizes": "maximize",
            },
        )

    def test_a_setting_put_back_to_vscodes_default_stays_so(self) -> None:
        # found 2026-12-22: the status bar or the layout icons, turned back on, were hidden again by every update
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        for key in self.h.WANTED_SETTINGS:  # one after another, to the last: `{}` is left
            with self.subTest(key):
                left = self.put_back(key)
                self.assertNotIn(key, left)
                for _ in range(2):  # the next update, and the one after it
                    self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"))
                    self.assertEqual(self.settings(), left)
        self.assertEqual(self.settings(), {})

    def test_codebase_search_put_back_to_its_default_stays_off(self) -> None:
        # a company's setup asks for it at every run
        self.run_cli("vscode-settings", "--codebase-search")
        self.assertEqual(self.run_cli("vscode-settings", "--codebase-search"), (0, "already set\n"), "on, as asked")
        self.run_cli("vscode-settings")  # a run that doesn't ask forgets nothing
        self.put_back("agents.codebaseIndex.enabled", "workbench.statusBar.visible")
        # nothing to write, and what was asked for isn't so: it says that too
        said = (0, "already set; codebase search left off\n")
        self.assertEqual(self.run_cli("vscode-settings", "--codebase-search"), said)
        self.assertNotIn("agents.codebaseIndex.enabled", self.settings())
        # turned off by its command, which writes false
        off = dict(self.settings(), **{"agents.codebaseIndex.enabled": False})
        (self.user / "settings.json").write_text(json.dumps(off))
        self.assertEqual(self.run_cli("vscode-settings", "--codebase-search"), said)
        self.assertEqual(self.settings(), off)
        self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"), "not asked for: nothing to say of it")

    def test_a_look_an_earlier_installer_wrote_is_remembered_from_the_next_run_on(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text(json.dumps(dict(self.h.WANTED_SETTINGS)))
        self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"))
        left = self.put_back("workbench.layoutControl.enabled")
        self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"))
        self.assertEqual(self.settings(), left)

    def test_a_setting_of_the_users_own_is_remembered_too(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text(json.dumps({"workbench.activityBar.location": "bottom"}))
        self.run_cli("vscode-settings")
        self.assertEqual(self.settings()["workbench.activityBar.location"], "bottom")
        left = self.put_back("workbench.activityBar.location")
        self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"))
        self.assertEqual(self.settings(), left)

    def test_a_key_new_to_the_look_is_added_where_the_others_were_written(self) -> None:
        older = {k: v for k, v in self.h.WANTED_SETTINGS.items() if k != "workbench.layoutControl.enabled"}
        with mock.patch.object(self.h, "WANTED_SETTINGS", older):
            self.run_cli("vscode-settings")
        self.put_back("workbench.statusBar.visible")
        self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
        self.assertIs(self.settings()["workbench.layoutControl.enabled"], False)
        self.assertNotIn("workbench.statusBar.visible", self.settings())

    def test_a_settings_file_deleted_or_without_a_word_starts_over(self) -> None:
        for text in (None, "", " \n"):
            with self.subTest(text):
                self.run_cli("vscode-settings", "--codebase-search")
                if text is None:
                    (self.user / "settings.json").unlink()
                else:
                    (self.user / "settings.json").write_text(text)
                self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
                self.assertEqual(self.settings(), self.h.WANTED_SETTINGS)
                self.assertEqual(self.run_cli("vscode-settings", "--codebase-search"), (0, "codebase search added\n"),
                                 "what the old file had is forgotten")

    def test_what_agentic_works_noted_as_the_persons_is_not_written(self) -> None:
        """An installer from before the record left none, but Agentic Works notes the status bar the person turned back
        on (since 1.1.51; note 822)."""
        noted = self.note_choices({"chosen": {"workbench.statusBar.visible": True, "agenticWorks.jira.enabled": False}})
        self.user.mkdir()
        (self.user / "settings.json").write_text(json.dumps({"workbench.startupEditor": "none"}))
        self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
        look = {k: v for k, v in self.h.WANTED_SETTINGS.items() if k != "workbench.statusBar.visible"}
        self.assertEqual(self.settings(), look)
        # kept, though Agentic Works' own note goes
        noted.unlink()
        self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"))
        self.assertEqual(self.settings(), look)

    def test_what_an_install_noted_as_the_persons_is_not_written(self) -> None:
        """Since 1.1.55 each install has a record of its own (a profile, or a browser), which names the User folder of
        the VS Code whose settings it is about. Any one of them says so; one that can't be read says nothing."""
        self.user.mkdir()
        linked = self.tmp / "linked"
        linked.symlink_to(self.user)
        for folder in (self.user, linked):  # as the installer names it, or through a link
            with self.subTest(folder):
                self.note_choices({"userDir": str(folder), "chosen": {"agenticWorks.jira.enabled": False}}, "0" * 16)
                self.note_choices({"userDir": str(folder), "chosen": {"workbench.statusBar.visible": True}}, "7" * 16)
                self.note_choices([], "f" * 16)
                (self.user / "settings.json").write_text(json.dumps({"editor.fontSize": 15}))
                shutil.rmtree(str(self.user / "globalStorage"), ignore_errors=True)
                self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
                self.assertNotIn("workbench.statusBar.visible", self.settings())
                self.assertIs(self.settings()["workbench.layoutControl.enabled"], False, "the rest of the look is")

    def test_a_choice_noted_for_another_vs_code_is_not_this_ones(self) -> None:
        other = self.tmp / "other" / "User"
        other.mkdir(parents=True)
        self.user.mkdir()
        for folder in (other, self.tmp / "gone" / "User", "\0"):
            with self.subTest(folder):
                self.note_choices({"userDir": str(folder), "chosen": {"workbench.statusBar.visible": True}}, "0" * 16)
                (self.user / "settings.json").write_text(json.dumps({"editor.fontSize": 15}))
                shutil.rmtree(str(self.user / "globalStorage"), ignore_errors=True)
                self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
                self.assertIs(self.settings()["workbench.statusBar.visible"], False)

    def test_a_choice_noted_that_is_the_looks_own_value_is_written(self) -> None:
        # the person hid a status bar their company shows, in another profile's VS Code; or the file says nothing of use
        for data in ({"chosen": {"workbench.statusBar.visible": False}}, {"chosen": ["workbench.statusBar.visible"]},
                     {"written": {"workbench.statusBar.visible": True}}, ["workbench.statusBar.visible"], None):
            with self.subTest(data):
                self.note_choices(data)
                self.user.mkdir(exist_ok=True)
                (self.user / "settings.json").write_text(json.dumps({"editor.fontSize": 15}))
                shutil.rmtree(str(self.user / "globalStorage"), ignore_errors=True)
                self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
                self.assertIs(self.settings()["workbench.statusBar.visible"], False)

    def test_what_agentic_works_needs_is_put_back(self) -> None:
        """Its terminals' `code`, and a company's own app for the Teams sign-in: no look, and it works less without."""
        app = "11111111-2222-4333-8444-555555555555:contoso.com"
        run = ("vscode-settings", "--codebase-search", "--teams-app", app)
        with mock.patch.dict("os.environ", {"AGENTIC_WORKS_TERMINAL_BIN": "/o/acme works/bin"}):
            self.run_cli(*run)
            before = self.put_back("agents.codebaseIndex.enabled")
            self.put_back("terminal.integrated.env.linux", "teams.signIn.clientId", "teams.signIn.tenant")
            self.assertEqual(self.run_cli(*run), (0, "codebase search left off\n"))
            self.assertEqual(self.settings(), before)

    def test_a_key_seen_before_is_still_brought_up_to_date(self) -> None:
        # an earlier installer's value, exactly; any other is the user's
        self.assertEqual(json.loads(self.h.merge_settings('{"a": 1}', {"a": 2}, {"a": 1}, {"a"})), {"a": 2})
        self.assertEqual(self.h.merge_settings('{"a": 3}', {"a": 2}, {"a": 1}, {"a"}), '{"a": 3}')
        self.assertEqual(self.h.merge_settings('{"b": 1}', {"a": 2}, {"a": 1}, {"a"}), '{"b": 1}', "gone stays gone")

    def test_the_record_is_beside_the_settings_it_is_about(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}')
        self.run_cli("vscode-settings")
        self.assertEqual(json.loads((self.user / self.RECORD).read_text()),
                         {"settings": sorted(self.h.WANTED_SETTINGS)}, "the look's names alone")
        self.assertEqual({p for p in self.tmp.rglob("*") if p.is_file()},
                         {self.user / "settings.json", self.user / self.RECORD}, "nothing anywhere else")
        inode = (self.user / self.RECORD).stat().st_ino
        self.run_cli("vscode-settings")
        self.assertEqual((self.user / self.RECORD).stat().st_ino, inode, "written only when it says something else")

    def test_a_record_that_cannot_be_read_counts_as_none(self) -> None:
        self.run_cli("vscode-settings")
        for text in (b"", b"garbage", b"[]", b"null", b'{"settings": 3}', b'{"settings": [3, ["x"], null]}',
                     b'{"settings": "workbench.statusBar.visible"}',
                     b'{"settings": {"workbench.statusBar.visible": 1}}', b"\xff"):
            with self.subTest(text):
                self.put_back("workbench.statusBar.visible")
                (self.user / self.RECORD).write_bytes(text)
                self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
                self.assertEqual(self.settings(), self.h.WANTED_SETTINGS)
                self.put_back("workbench.statusBar.visible")
                self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"), "and it is written afresh")

    def test_a_record_that_cannot_be_written_costs_no_more_than_that(self) -> None:
        self.user.mkdir()
        (self.user / "globalStorage").write_text("in the way")
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
        self.assertEqual(self.settings(), self.h.WANTED_SETTINGS)
        self.assertIn("installer.json", err.getvalue(), "the installer's log says so")

    def test_settings_with_comments_leave_no_record(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text('{\n  // mine\n  "editor.fontSize": 15\n}\n')
        self.assertEqual(self.run_cli("vscode-settings")[0], 2)
        self.assertFalse((self.user / self.RECORD).exists())

    def test_status_bar_hidden_unless_the_user_set_it(self) -> None:
        # Sean, 2026-12-19: no status bar by default. A value in the file is the user's, and is kept
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertIs(json.loads((self.user / "settings.json").read_text())["workbench.statusBar.visible"], False)
        (self.user / "settings.json").write_text(json.dumps({"workbench.statusBar.visible": True}))
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertIs(json.loads((self.user / "settings.json").read_text())["workbench.statusBar.visible"], True,
                      "a value the user set is kept")

    def test_layout_icons_hidden_unless_the_user_set_it(self) -> None:
        # Sean, 2026-12-22: no layout icons at the title bar's right by default. A value in the file is the user's, and
        # is kept
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertIs(json.loads((self.user / "settings.json").read_text())["workbench.layoutControl.enabled"], False)
        (self.user / "settings.json").write_text(json.dumps({"workbench.layoutControl.enabled": True}))
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertIs(json.loads((self.user / "settings.json").read_text())["workbench.layoutControl.enabled"], True,
                      "a value the user set is kept")

    def test_a_tab_double_clicked_hides_the_other_groups_unless_the_user_set_it(self) -> None:
        # Sean, 2026-12-22: a double-click on a chat's tab left a narrow strip of the group beside it, as VS Code's own
        # "expand" does; "maximize" hides the group. A value the user set is kept, VS Code's own too
        key = "workbench.editor.doubleClickTabToToggleEditorGroupSizes"
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertEqual(json.loads((self.user / "settings.json").read_text())[key], "maximize")
        for theirs in ("expand", "off"):
            (self.user / "settings.json").write_text(json.dumps({key: theirs}))
            self.assertEqual(self.run_cli("vscode-settings")[0], 0)
            self.assertEqual(json.loads((self.user / "settings.json").read_text())[key], theirs,
                             "a value the user set is kept")

    def test_files_open_in_tabs_of_their_own_and_an_emptied_group_stays(self) -> None:
        # Sean, in the profile (2026-11-28): a file opened from the Explorer replaced the one before it (VS Code's preview
        # tab), and closing the last file closed its group, so the Claude tab's group spread over the editor area
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        data = json.loads((self.user / "settings.json").read_text())
        self.assertIs(data["workbench.editor.enablePreview"], False)
        self.assertIs(data["workbench.editor.closeEmptyGroups"], False)
        (self.user / "settings.json").write_text(json.dumps({"workbench.editor.enablePreview": True}))
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertIs(json.loads((self.user / "settings.json").read_text())["workbench.editor.enablePreview"], True,
                      "a value the user set is kept")

    def test_terminal_bin_puts_own_code_first_in_its_terminals(self) -> None:
        """Agentic Works' own VS Code (note 811): `code` in its terminal is its own, through PATH; and CHROME_DESKTOP,
        which names its windows (the dock), is not in its terminals, so an Electron program started from one isn't
        shown under its icon."""
        key = "terminal.integrated.env.linux"
        self.run_cli("vscode-settings")
        self.assertNotIn(key, json.loads((self.user / "settings.json").read_text()), "only when given")
        with mock.patch.dict("os.environ", {"AGENTIC_WORKS_TERMINAL_BIN": "/o/acme works/bin"}):
            self.assertEqual(self.run_cli("vscode-settings")[0], 0)
            self.assertEqual(json.loads((self.user / "settings.json").read_text())[key],
                             {"PATH": "/o/acme works/bin:${env:PATH}", "CHROME_DESKTOP": None})
            (self.user / "settings.json").write_text(json.dumps({key: {"FOO": "1"}}))
            self.run_cli("vscode-settings")
            self.assertEqual(json.loads((self.user / "settings.json").read_text())[key], {"FOO": "1"},
                             "a value the user set is kept")

    def test_terminal_env_an_earlier_installer_wrote_is_brought_up_to_date(self) -> None:
        """1.1.19-1.1.21's installer wrote PATH alone: that value, exactly, is replaced; any other is the user's."""
        key = "terminal.integrated.env.linux"
        self.user.mkdir(parents=True, exist_ok=True)
        with mock.patch.dict("os.environ", {"AGENTIC_WORKS_TERMINAL_BIN": "/o/acme works/bin"}):
            (self.user / "settings.json").write_text(json.dumps({key: {"PATH": "/o/acme works/bin:${env:PATH}"}}))
            self.assertEqual(self.run_cli("vscode-settings")[0], 0)
            self.assertEqual(json.loads((self.user / "settings.json").read_text())[key],
                             {"PATH": "/o/acme works/bin:${env:PATH}", "CHROME_DESKTOP": None})
            mine = {"PATH": "/o/acme works/bin:/mine:${env:PATH}"}
            (self.user / "settings.json").write_text(json.dumps({key: mine}))
            self.run_cli("vscode-settings")
            self.assertEqual(json.loads((self.user / "settings.json").read_text())[key], mine, "the user's is kept")

    def test_codebase_search_added_only_when_asked_and_absent(self) -> None:
        code, out = self.run_cli("vscode-settings", "--codebase-search")
        self.assertEqual(code, 0)
        self.assertEqual(out, "codebase search added\n")
        self.assertIs(json.loads((self.user / "settings.json").read_text())["agents.codebaseIndex.enabled"], True)
        (self.user / "settings.json").write_text(json.dumps({"agents.codebaseIndex.enabled": False}))
        (self.user / self.RECORD).unlink()  # as on a first run
        code, out = self.run_cli("vscode-settings", "--codebase-search")
        self.assertEqual(code, 0)
        self.assertEqual(out, "codebase search left off\n", "the look's keys added, the user's false kept")
        self.assertIs(json.loads((self.user / "settings.json").read_text())["agents.codebaseIndex.enabled"], False,
                      "a value the user set is kept")
        (self.user / "settings.json").write_text("{}")
        self.run_cli("vscode-settings")
        self.assertNotIn("agents.codebaseIndex.enabled", json.loads((self.user / "settings.json").read_text()))

    def test_teams_app_added_only_when_asked_and_absent(self) -> None:
        app = "0A1B2C3D-4E5F-4A6B-8C7D-9E0F1A2B3C4D"
        code, out = self.run_cli("vscode-settings", "--teams-app", app + ":Contoso.onmicrosoft.com")
        self.assertEqual((code, out), (0, ""))
        data = json.loads((self.user / "settings.json").read_text())
        self.assertEqual((data["teams.signIn.clientId"], data["teams.signIn.tenant"]),
                         (app.lower(), "contoso.onmicrosoft.com"))
        self.assertIn("chat.disableAIFeatures", data, "with the look's keys")
        # a tenant GUID, with --codebase-search too
        (self.user / "settings.json").write_text("{}")
        code, out = self.run_cli("vscode-settings", "--codebase-search", "--teams-app", app + ":" + app)
        self.assertEqual((code, out), (0, "codebase search added\n"))
        self.assertEqual(json.loads((self.user / "settings.json").read_text())["teams.signIn.tenant"], app.lower())
        # either already set: both kept as they are, so an app never meets another's tenant
        for have in ({"teams.signIn.clientId": "mine"}, {"teams.signIn.tenant": "fabrikam.com"}):
            (self.user / "settings.json").write_text(json.dumps(have))
            code, _ = self.run_cli("vscode-settings", "--teams-app", app + ":contoso.com")
            self.assertEqual(code, 0)
            data = json.loads((self.user / "settings.json").read_text())
            self.assertEqual({k: v for k, v in data.items() if k.startswith("teams.")}, have)
        # without the flag: neither
        (self.user / "settings.json").write_text("{}")
        self.run_cli("vscode-settings")
        self.assertFalse(any(k.startswith("teams.") for k in json.loads((self.user / "settings.json").read_text())))

    def test_teams_app_shape_is_checked(self) -> None:
        for bad in ("x:y", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d:contoso",
                    ":contoso.com", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d:contoso com"):
            with self.subTest(bad), contextlib.redirect_stderr(io.StringIO()):
                code, _ = self.run_cli("vscode-settings", "--teams-app", bad)
                self.assertEqual(code, 1)
                self.assertFalse((self.user / "settings.json").exists(), "nothing written")

    def test_teams_app_in_jsonc_is_printed(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text('{\n  // mine\n  "editor.fontSize": 15\n}\n')
        code, out = self.run_cli("vscode-settings", "--teams-app", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d:contoso.com")
        self.assertEqual(code, 2)
        self.assertIn('"teams.signIn.clientId": "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",', out)
        self.assertIn('"teams.signIn.tenant": "contoso.com",', out)

    def test_keeps_foreign_keys(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text(
            json.dumps({"editor.fontSize": 15, "workbench.startupEditor": "welcomePage"})
        )
        code, _ = self.run_cli("vscode-settings")
        self.assertEqual(code, 0)
        data = json.loads((self.user / "settings.json").read_text())
        self.assertEqual(data["editor.fontSize"], 15)
        self.assertEqual(data["workbench.startupEditor"], "welcomePage")
        self.assertEqual(data["workbench.activityBar.location"], "top")

    def test_jsonc_is_not_rewritten(self) -> None:
        self.user.mkdir()
        raw = b'{\n  // my font\n  "editor.fontSize": 15\n}\n'
        (self.user / "settings.json").write_bytes(raw)
        self.assertIsNone(self.h.merge_settings(raw.decode(), {"a": 1}))
        code, out = self.run_cli("vscode-settings")
        self.assertEqual(code, 2)
        self.assertIn('"workbench.activityBar.location": "top"', out)
        self.assertIn('"chat.disableAIFeatures": true', out)
        self.assertEqual((self.user / "settings.json").read_bytes(), raw)

    def test_untouched_when_all_present(self) -> None:
        self.user.mkdir()
        raw = (
            b'{"chat.disableAIFeatures":true,"workbench.startupEditor":"none",'
            b'"workbench.secondarySideBar.defaultVisibility":"hidden","workbench.activityBar.location":"top",'
            b'"workbench.editor.enablePreview":false,"workbench.editor.closeEmptyGroups":false,'
            b'"workbench.statusBar.visible":false,"workbench.layoutControl.enabled":false,'
            b'"workbench.editor.doubleClickTabToToggleEditorGroupSizes":"maximize",'
            b'"agents.firstStart.openClaudeTab":false}'  # false: the Agents part already opened its tab
        )
        (self.user / "settings.json").write_bytes(raw)
        code, out = self.run_cli("vscode-settings")
        self.assertEqual((code, out.strip()), (0, "already set"))
        self.assertEqual((self.user / "settings.json").read_bytes(), raw)

    def test_non_ascii_kept(self) -> None:
        self.user.mkdir()
        (self.user / "settings.json").write_text('{"x": "café"}', encoding="utf-8")
        self.run_cli("vscode-settings")
        raw = (self.user / "settings.json").read_text(encoding="utf-8")
        self.assertIn("café", raw)
        self.assertNotIn("\\u00e9", raw)

    def test_mode_kept_on_rewrite(self) -> None:
        self.user.mkdir()
        path = self.user / "settings.json"
        path.write_text("{}")
        path.chmod(0o600)
        self.run_cli("vscode-settings")
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_symlinked_settings_kept_a_symlink(self) -> None:
        self.user.mkdir()
        target = self.tmp / "dotfiles" / "settings.json"
        target.parent.mkdir()
        target.write_text(json.dumps({"editor.fontSize": 15}))
        link = self.user / "settings.json"
        link.symlink_to(target)
        self.assertEqual(self.run_cli("vscode-settings")[0], 0)
        self.assertTrue(link.is_symlink())
        data = json.loads(target.read_text())
        self.assertEqual(data["editor.fontSize"], 15)
        self.assertEqual(data["workbench.activityBar.location"], "top")

    def test_non_utf8_treated_as_jsonc(self) -> None:
        self.user.mkdir()
        raw = b'{"x": "caf\xe9"}'
        (self.user / "settings.json").write_bytes(raw)
        self.assertEqual(self.run_cli("vscode-settings")[0], 2)
        self.assertEqual((self.user / "settings.json").read_bytes(), raw)

    def test_rewrite_writes_the_file_again_though_nothing_is_absent(self) -> None:
        # the window VS Code opens to make a profile misses a settings.json written before it watches the file, until
        # the file is written again (VS Code 1.129, 2026-11-28): --rewrite is that second write
        self.user.mkdir()
        path = self.user / "settings.json"
        path.write_text(json.dumps(dict(self.h.WANTED_SETTINGS)))
        raw, inode = path.read_bytes(), path.stat().st_ino
        self.assertEqual(self.run_cli("vscode-settings"), (0, "already set\n"))
        self.assertEqual(path.stat().st_ino, inode, "without it: the file is left alone")
        self.assertEqual(self.run_cli("vscode-settings", "--rewrite", "0"), (0, "already set\n"))
        self.assertEqual(path.read_bytes(), raw)
        self.assertNotEqual(path.stat().st_ino, inode, "written again: a new file in its place")

    def test_rewrite_waits_first_and_no_longer_than_a_minute(self) -> None:
        with mock.patch.object(self.h.time, "sleep") as slept:
            self.run_cli("vscode-settings", "--rewrite", "7")
            self.run_cli("vscode-settings", "--rewrite", "9999")
        self.assertEqual([c[0][0] for c in slept.call_args_list], [7, 60])

    def test_rewrite_writes_settings_with_comments_again_as_they_are(self) -> None:
        self.user.mkdir()
        path = self.user / "settings.json"
        raw = b'{\n  // mine\n  "x": "caf\xe9"\n}\n'
        path.write_bytes(raw)
        inode = path.stat().st_ino
        code, out = self.run_cli("vscode-settings", "--rewrite", "0")
        self.assertEqual(code, 2)
        self.assertIn("Add these lines yourself", out)
        self.assertEqual(path.read_bytes(), raw)
        self.assertNotEqual(path.stat().st_ino, inode)


class VscodeRunningTests(_Case):
    """Running means: the code.lock of this user data directory names a live process."""

    def _lock(self, text: str) -> None:
        self.user.mkdir(parents=True, exist_ok=True)
        (self.user.parent / "code.lock").write_text(text, encoding="utf-8")

    def test_no_lock_is_not_running(self) -> None:
        self.assertFalse(self.h.vscode_running())

    def test_live_pid_is_running(self) -> None:
        self._lock(str(os.getpid()))
        self.assertTrue(self.h.vscode_running())

    def test_dead_pid_or_garbage_is_not_running(self) -> None:
        dead = subprocess.Popen([sys.executable, "-c", "pass"])
        dead.wait()
        self._lock(str(dead.pid))
        self.assertFalse(self.h.vscode_running())
        # not a process number: one too large to be one makes os.kill raise, and 0 or less names a group of processes
        for junk in ("not a pid", "0", "-5", "99999999999999999999", "\0\0\0\0"):
            self._lock(junk)
            self.assertFalse(self.h.vscode_running(), junk)

    def test_a_lock_not_written_as_vscode_writes_one_names_no_vscode(self) -> None:
        # VS Code writes its process number in plain digits. Python reads more than that as a number: zeros or a sign in
        # front, an underscore between digits, digits of another script
        pid = str(os.getpid())
        forms = ["0" + pid, "+" + pid, "".join(chr(0x0660 + int(d)) for d in pid)]
        if len(pid) > 1:  # in a container the tests can be process 1
            forms.append(pid[0] + "_" + pid[1:])
        for text in forms:
            self._lock(text)
            self.assertFalse(self.h.vscode_running(), text)
        self._lock(pid + "\n")
        self.assertTrue(self.h.vscode_running())


class VscodeAnswersTests(_Case):
    """vscode-running: a `code` call made now would be handed to a VS Code already running on this user data directory,
    and so its options would hold for the window it opens and no other. VS Code finds the one running by a socket named
    after the directory and its version; a lock alone doesn't say so (after an update on disk, the new `code` looks for
    another socket and starts a second VS Code)."""

    VERSION = "1.129.1"

    def setUp(self) -> None:
        super().setUp()
        self.runtime = self.tmp / "run"  # short: a socket's path has some hundred bytes at most
        self.runtime.mkdir()
        env = mock.patch.dict("os.environ", {"XDG_RUNTIME_DIR": str(self.runtime)})
        env.start()
        self.addCleanup(env.stop)
        for name in ("VSCODE_PORTABLE", "VSCODE_APPDATA", "VSCODE_DEV"):
            os.environ.pop(name, None)

    def _listen(self, path: Path) -> socket.socket:
        """A VS Code answering on path: a listening socket (a connection to it succeeds without being accepted)."""
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.addCleanup(server.close)
        server.bind(str(path))
        server.listen(1)
        return server

    def _running(self, version: str = VERSION) -> Tuple[int, str]:
        return self.run_cli("vscode-running", "--code-version", version)

    def test_the_socket_is_where_vscode_looks(self) -> None:
        # the first: seen beside VS Code 1.129.1 on Linux, 2026-11-28
        with mock.patch.dict("os.environ", {"AGENTIC_WORKS_VSCODE_USER_DIR": "/tmp/proftest/ed/.config/Code/User",
                                            "XDG_RUNTIME_DIR": "/run/user/1000"}):
            with mock.patch.object(sys, "platform", "linux"):
                self.assertEqual(self.h._main_socket("1.129.1"), Path("/run/user/1000/vscode-d4046cee-1.12-main.sock"))
                self.assertEqual(self.h._main_socket("1.130.0"), Path("/run/user/1000/vscode-d4046cee-1.13-main.sock"))
                del os.environ["XDG_RUNTIME_DIR"]
                self.assertEqual(self.h._main_socket("1.129.1"), Path("/tmp/proftest/ed/.config/Code/1.12-main.sock"))
                os.environ["XDG_RUNTIME_DIR"] = "/run/user/1000"
            with mock.patch.object(sys, "platform", "darwin"):  # macOS: beside the data, whatever the environment
                self.assertEqual(self.h._main_socket("1.129.1"), Path("/tmp/proftest/ed/.config/Code/1.12-main.sock"))

    def test_a_vscode_answering_is_running(self) -> None:
        self.assertEqual(self._running(), (2, "VS Code isn't surely running\n"))
        self._listen(self.h._main_socket(self.VERSION))
        self.assertEqual(self._running(), (0, "running\n"))
        # VS Code names the socket by its version's first four characters
        self.assertEqual(self._running("1.120.0")[0], 0)
        self.assertEqual(self._running("1.130.0")[0], 2, "the code on disk is newer than the VS Code running")
        self.assertEqual(self._running("2.129.1")[0], 2)

    def test_without_a_runtime_directory_the_socket_is_beside_the_data(self) -> None:
        del os.environ["XDG_RUNTIME_DIR"]
        self.user.mkdir(parents=True)
        self._listen(self.user.parent / "1.12-main.sock")
        self.assertEqual(self._running(), (0, "running\n"))

    def test_a_lock_alone_is_not_running(self) -> None:
        self.user.mkdir(parents=True)
        (self.user.parent / "code.lock").write_text(str(os.getpid()))
        self.assertTrue(self.h.vscode_running(), "alive: reason enough not to write beside it")
        self.assertEqual(self._running()[0], 2, "but nothing answers where code would look")

    def test_a_socket_nothing_answers_on_is_not_running(self) -> None:
        path = self.h._main_socket(self.VERSION)
        left = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        left.bind(str(path))
        left.close()  # what a VS Code that crashed leaves: code, finding it dead, starts a VS Code
        self.assertTrue(path.exists())
        self.assertEqual(self._running()[0], 2)
        path.unlink()
        path.write_text("not a socket")
        self.assertEqual(self._running()[0], 2)

    def test_a_socket_in_another_runtime_directory_is_not_running(self) -> None:
        self._listen(self.h._main_socket(self.VERSION))
        other = self.tmp / "other-runtime"
        other.mkdir()
        with mock.patch.dict("os.environ", {"XDG_RUNTIME_DIR": str(other)}):
            self.assertEqual(self._running()[0], 2, "code, started in this environment, would look there")

    def test_an_environment_that_names_vscode_other_data_is_not_running(self) -> None:
        self._listen(self.h._main_socket(self.VERSION))
        for name in ("VSCODE_PORTABLE", "VSCODE_APPDATA", "VSCODE_DEV"):
            with mock.patch.dict("os.environ", {name: str(self.tmp / "elsewhere")}):
                self.assertEqual(self._running()[0], 2, name)
        self.assertEqual(self._running()[0], 0)

    def test_a_version_that_is_none_is_not_running(self) -> None:
        self._listen(self.h._main_socket(self.VERSION))
        for version in ("", "1.12", "code 1.129.1", "1.129.1 extra", "1.129.1\n1.130.0", "../../1.12", "v1.129.1"):
            self.assertEqual(self._running(version)[0], 2, version)


class VscodeUntrustedTests(_Case):
    """vscode-untrusted: VS Code surely doesn't trust a folder, so a window on it opens a file from elsewhere with no
    question (note 810, the early window's note). VS Code trusts a folder that is in its list, and all that is in it. It
    keeps the list where its profiles share it, since 1.129, and before that in its own data."""

    KEY = "content.trust.model.key"

    def setUp(self) -> None:
        super().setUp()
        self.shared = self.home / ".vscode-shared" / "sharedStorage" / "state.vscdb"
        self.older = self.user / "globalStorage" / "state.vscdb"
        self.folder = self.tmp / "Works" / "site"
        self.folder.mkdir(parents=True)

    def _store(self, db: Path, value: Optional[str]) -> None:
        """A state.vscdb as VS Code makes one, with that value under the key; without the key when it is None."""
        db.parent.mkdir(parents=True, exist_ok=True)
        con = sqlite3.connect(str(db))
        con.execute("CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")
        con.execute("DELETE FROM ItemTable")
        con.execute("INSERT INTO ItemTable VALUES ('colorThemeData', '{}')")
        if value is not None:
            con.execute("INSERT INTO ItemTable VALUES (?, ?)", (self.KEY, value))
        con.commit()
        con.close()

    @staticmethod
    def _list(*folders: object, scheme: str = "file", trusted: bool = True) -> str:
        return json.dumps({"uriTrustInfo": [{"uri": {"$mid": 1, "path": str(f), "scheme": scheme}, "trusted": trusted}
                                            for f in folders]})

    def _untrusted(self, folder: Optional[Path] = None) -> Tuple[int, str]:
        return self.run_cli("vscode-untrusted", str(folder or self.folder))

    def test_a_folder_in_no_list_is_untrusted(self) -> None:
        self._store(self.shared, self._list("/elsewhere", self.tmp / "Works" / "sit", self.tmp / "Works" / "site2"))
        self.assertEqual(self._untrusted(), (0, "not trusted\n"))
        self._store(self.older, None)  # no folder was ever trusted in there
        self.assertEqual(self._untrusted(), (0, "not trusted\n"))
        self.shared.unlink()
        self.assertEqual(self._untrusted(), (0, "not trusted\n"), "a VS Code before 1.129 has that one list")

    def test_a_folder_in_either_list_is_trusted(self) -> None:
        for trusting, other in ((self.shared, self.older), (self.older, self.shared)):
            self._store(trusting, self._list("/elsewhere", self.folder))
            self._store(other, self._list("/elsewhere"))
            self.assertEqual(self._untrusted(), (2, "VS Code trusts it, or may\n"), trusting)

    def test_a_folder_in_a_trusted_one_is_trusted(self) -> None:
        for above in (self.folder.parent, self.tmp, "/", f"{self.folder.parent}/"):
            self._store(self.shared, self._list(above))
            self.assertEqual(self._untrusted()[0], 2, above)
        self._store(self.shared, self._list(self.folder / "within"))
        self.assertEqual(self._untrusted()[0], 0, "one inside it says nothing of it")

    def test_the_same_folder_under_another_name_is_trusted(self) -> None:
        # a Mac's disk takes no notice of capitals, and neither does VS Code there
        self._store(self.shared, self._list(str(self.folder).upper()))
        self.assertEqual(self._untrusted()[0], 2)
        link = self.tmp / "link"
        link.symlink_to(self.folder)
        for listed, asked in ((self.folder, link), (link, link)):
            self._store(self.shared, self._list(listed))
            self.assertEqual(self._untrusted(asked)[0], 2, (listed, asked))

    def test_a_folder_of_another_computer_is_another_folder(self) -> None:
        self._store(self.shared, self._list(self.folder, scheme="vscode-remote"))
        self.assertEqual(self._untrusted()[0], 0)
        self._store(self.shared, self._list(self.folder, trusted=False))
        self.assertEqual(self._untrusted()[0], 0)

    def test_what_cant_be_told_may_be_trusted(self) -> None:
        self.assertEqual(self._untrusted(), (2, "VS Code trusts it, or may\n"), "no list anywhere")
        for value in ("not JSON", "[]", "null", '{"uriTrustInfo": 1}', '{"uriTrustInfo": [1]}', '{"uriTrustInfo": [{"trusted": true}]}',
                      '{"uriTrustInfo": [{"trusted": true, "uri": {"scheme": "file", "path": 1}}]}'):
            self._store(self.shared, value)
            self.assertEqual(self._untrusted()[0], 2, value)
        self.shared.write_bytes(b"no database")
        self._store(self.older, None)
        self.assertEqual(self._untrusted()[0], 2, "one of the two can't be read")

    def test_it_changes_nothing(self) -> None:
        self._store(self.shared, self._list("/elsewhere"))
        before = self.shared.read_bytes()
        self.assertEqual(self._untrusted()[0], 0)
        self.assertEqual(self.shared.read_bytes(), before)
        self.assertEqual(sorted(p.name for p in self.shared.parent.iterdir()), ["state.vscdb"])
        self.assertFalse(self.older.parent.exists())


class UserDirTests(unittest.TestCase):
    """VS Code's User folder, as VS Code itself finds it."""

    def _user_dir(self, platform: str, **env: str) -> Path:
        with mock.patch.dict("os.environ", dict(env, HOME="/home/me"), clear=True):
            with mock.patch.object(sys, "platform", platform):
                return _load_script().user_dir()

    def test_linux(self) -> None:
        self.assertEqual(self._user_dir("linux"), Path("/home/me/.config/Code/User"))
        self.assertEqual(self._user_dir("linux", XDG_CONFIG_HOME="/home/me/cfg"), Path("/home/me/cfg/Code/User"))
        self.assertEqual(self._user_dir("linux", XDG_CONFIG_HOME=""), Path("/home/me/.config/Code/User"))

    def test_macos(self) -> None:
        there = Path("/home/me/Library/Application Support/Code/User")
        self.assertEqual(self._user_dir("darwin"), there)
        self.assertEqual(self._user_dir("darwin", XDG_CONFIG_HOME="/home/me/cfg"), there)

    def test_the_one_given(self) -> None:
        self.assertEqual(self._user_dir("linux", AGENTIC_WORKS_VSCODE_USER_DIR="/data/User", XDG_CONFIG_HOME="/x"),
                         Path("/data/User"))


class LayoutTests(_Case):
    def _db(self) -> sqlite3.Connection:
        return sqlite3.connect(str(self.user / "globalStorage" / "state.vscdb"))

    def _make_db(self, items: dict) -> Path:
        db = self.user / "globalStorage" / "state.vscdb"
        db.parent.mkdir(parents=True)
        con = sqlite3.connect(str(db))
        con.execute("CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")
        con.executemany("INSERT INTO ItemTable (key, value) VALUES (?, ?)", list(items.items()))
        con.commit()
        con.close()
        return db

    def _layout(self, running: bool = False) -> Tuple[int, str]:
        with mock.patch.object(self.h, "vscode_running", return_value=running):
            return self.run_cli("vscode-layout")

    def test_layout_order_and_hidden(self) -> None:
        entry = self.h.layout_entry([], [])
        self.assertEqual([e["id"] for e in entry], SHOWN + HIDDEN)
        for i, e in enumerate(entry[:len(SHOWN)]):
            self.assertEqual(e, {"id": SHOWN[i], "pinned": True, "visible": True, "order": i})
        for e in entry[len(SHOWN):]:
            self.assertFalse(e["pinned"])
            self.assertFalse(e["visible"])

    def test_layout_keeps_unknown_ids(self) -> None:
        foo = {"id": "workbench.view.extension.foo", "pinned": True, "visible": True, "order": 9}
        entry = self.h.layout_entry([foo, {"id": "workbench.view.scm", "pinned": True, "visible": True}], [])
        self.assertIn(foo, entry)
        self.assertEqual([e["visible"] for e in entry if e["id"] == "workbench.view.scm"], [False])

    def test_codex_containers_hidden(self) -> None:
        pkg = self.exts / "openai.chatgpt-1.2.3" / "package.json"
        pkg.parent.mkdir(parents=True)
        pkg.write_text(json.dumps({"contributes": {"viewsContainers": {"activitybar": [{"id": "codex"}]}}}))
        self.assertEqual(self._layout()[0], 0)
        con = self._db()
        (value,) = con.execute("SELECT value FROM ItemTable WHERE key=?", (KEY,)).fetchone()
        con.close()
        hidden = [e["id"] for e in json.loads(value) if not e["visible"]]
        self.assertIn("workbench.view.extension.codex", hidden)

    def _shown_hidden(self) -> Tuple[List[str], List[str]]:
        con = self._db()
        (value,) = con.execute("SELECT value FROM ItemTable WHERE key=?", (KEY,)).fetchone()
        con.close()
        entry = json.loads(value)
        shown = sorted((e for e in entry if e["visible"]), key=lambda e: e["order"])
        return [e["id"] for e in shown], [e["id"] for e in entry if not e["visible"]]

    def _fresh(self) -> None:
        db = self.user / "globalStorage" / "state.vscdb"
        if db.exists():
            db.unlink()

    def test_the_company_files_activity_bar(self) -> None:
        """A company file's activityBar (note 810): those icons, in its order, each once; the rest of those the installer
        knows, Claude Code's and Codex's among them, hidden."""
        pkg = self.exts / "openai.chatgpt-1.2.3" / "package.json"
        pkg.parent.mkdir(parents=True)
        pkg.write_text(json.dumps({"contributes": {"viewsContainers": {"activitybar": [{"id": "codex"}]}}}))
        self.company.parent.mkdir(parents=True)
        self.company.write_text(json.dumps({"name": "Acme Works",
                                            "activityBar": ["repos", "ai", "teams", "jira", "extensions", "ai"]}))
        self.assertEqual(self._layout(), (0, "the company file's activity bar: repos, ai, teams, jira, extensions\n"))
        self.assertEqual(self._shown_hidden(), (
            ["workbench.view.extension.gannet", "workbench.view.extension.perch", "workbench.view.extension.chirp",
             "workbench.view.extension.jay", "workbench.view.extensions"],
            ["workbench.view.explorer", "workbench.view.search"] + HIDDEN[:3] + ["workbench.view.extension.pigeon"]
            + HIDDEN[3:] + ["workbench.view.extension.codex"]))

    def test_a_bad_activity_bar_gets_the_default_with_why(self) -> None:
        bad = ("the company file's activityBar isn't a list of explorer, search, scm, debug, testing, extensions, ai, "
               "teams, email, jira, repos; the default icons were written\n")
        self.company.parent.mkdir(parents=True)
        for value in ("repos", [], ["repos", "Explorer"], ["repos", 7], {"repos": True}, None):
            with self.subTest(value=value):
                self._fresh()
                self.company.write_text(json.dumps({"name": "Acme Works", "activityBar": value}))
                self.assertEqual(self._layout(), (0, bad))
                self.assertEqual(self._shown_hidden(), (SHOWN, HIDDEN))

    def test_no_company_or_no_activity_bar_is_the_default(self) -> None:
        """No line, as before: no company file, one Agentic Works doesn't read (no name), or one without an activityBar."""
        self.company.parent.mkdir(parents=True)
        for text in (None, '{"activityBar": ["repos"]}', '{"name": "Acme Works"}'):
            with self.subTest(text=text):
                self._fresh()
                if text is not None:
                    self.company.write_text(text)
                self.assertEqual(self._layout(), (0, ""))
                self.assertEqual(self._shown_hidden(), (SHOWN, HIDDEN))

    def test_fresh_db_gets_layout_and_marker(self) -> None:
        code, out = self._layout()
        self.assertEqual((code, out), (0, ""))
        con = self._db()
        (value,) = con.execute("SELECT value FROM ItemTable WHERE key=?", (KEY,)).fetchone()
        marker = con.execute("SELECT 1 FROM ItemTable WHERE key=?", (MARKER,)).fetchone()
        con.close()
        self.assertEqual(json.loads(value), self.h.layout_entry([], []))
        self.assertIsNotNone(marker)

    def _hidden_commands(self) -> dict:
        con = self._db()
        row = con.execute("SELECT value FROM ItemTable WHERE key=?", ("menu.hiddenCommands",)).fetchone()
        con.close()
        return json.loads(row[0]) if row else {}

    def test_title_buttons_hidden_with_the_layout(self) -> None:
        # Agents' two buttons are the only ones left on an editor's title bar (Sean, 2026-12-19): Claude Code's and
        # Codex's "open" buttons (on every editor's, Get started included), VS Code's Split Editor, and its Unlock
        # Group (on every Claude or Codex tab, whose group Agents locks) with Lock Group, its twin in a floating
        # window; hidden as a right-click in the title bar would, in the same one-time write as the icons
        self.assertEqual(self._layout()[0], 0)
        self.assertEqual(self._hidden_commands(), {"EditorTitle": [
            "claude-vscode.editor.openLast", "claude-vscode.terminal.open", "chatgpt.openSidebar",
            "workbench.action.splitEditor", "workbench.action.unlockEditorGroup", "workbench.action.lockEditorGroup"]})

    def test_hidden_title_buttons_merge_with_what_is_there(self) -> None:
        # the user's own hides kept, in their order; ours added after them, each once
        mine = {"EditorTitle": ["markdown.showPreviewToSide", "workbench.action.splitEditor", "chatgpt.openSidebar"],
                "ViewTitle": ["x.y"]}
        self._make_db({"menu.hiddenCommands": json.dumps(mine)})
        self.assertEqual(self._layout()[0], 0)
        self.assertEqual(self._hidden_commands(), {"EditorTitle": [
            "markdown.showPreviewToSide", "workbench.action.splitEditor", "chatgpt.openSidebar",
            "claude-vscode.editor.openLast", "claude-vscode.terminal.open", "workbench.action.unlockEditorGroup",
            "workbench.action.lockEditorGroup"], "ViewTitle": ["x.y"]})

    def test_hidden_title_buttons_left_alone_when_not_json(self) -> None:
        self._make_db({"menu.hiddenCommands": "not json"})
        self.assertEqual(self._layout()[0], 0)
        con = self._db()
        (value,) = con.execute("SELECT value FROM ItemTable WHERE key=?", ("menu.hiddenCommands",)).fetchone()
        con.close()
        self.assertEqual(value, "not json")

    def test_title_buttons_not_touched_on_a_used_vscode(self) -> None:
        self._make_db({KEY: json.dumps([{"id": "workbench.view.scm", "pinned": True, "visible": True}])})
        self.assertEqual(self._layout()[0], 2)
        self.assertEqual(self._hidden_commands(), {}, "a VS Code already in use keeps its title bar")

    def _panels(self) -> Optional[str]:
        con = self._db()
        row = con.execute("SELECT value FROM ItemTable WHERE key=?", ("workbench.panel.pinnedPanels",)).fetchone()
        con.close()
        return row[0] if row else None

    def test_debug_console_hidden_with_the_layout(self) -> None:
        # the panel's Debug Console tab, hidden as a right-click on it would (Sean, 2026-11-29), in the same one-time
        # write as the icons; the panel's other tabs are left to VS Code
        self.assertEqual(self._layout()[0], 0)
        self.assertEqual(json.loads(self._panels()), [{"id": "workbench.panel.repl", "pinned": False, "visible": False}])

    def test_debug_console_hidden_among_the_panels_there(self) -> None:
        terminal = {"id": "terminal", "pinned": True, "visible": True, "order": 0}
        self._make_db({"workbench.panel.pinnedPanels": json.dumps(
            [terminal, {"id": "workbench.panel.repl", "pinned": True, "visible": True, "order": 1}])})
        self.assertEqual(self._layout()[0], 0)
        self.assertEqual(json.loads(self._panels()),
                         [terminal, {"id": "workbench.panel.repl", "pinned": False, "visible": False}])

    def test_panels_left_alone_when_not_json(self) -> None:
        self._make_db({"workbench.panel.pinnedPanels": "not json"})
        self.assertEqual(self._layout()[0], 0)
        self.assertEqual(self._panels(), "not json")

    def test_panel_not_touched_on_a_used_vscode(self) -> None:
        self._make_db({KEY: json.dumps([{"id": "workbench.view.scm", "pinned": True, "visible": True}])})
        self.assertEqual(self._layout()[0], 2)
        self.assertIsNone(self._panels(), "a VS Code already in use keeps its panel")

    def test_first_window_maximized_on_a_vscode_never_started(self) -> None:
        storage = self.user / "globalStorage" / "storage.json"
        self.assertEqual(self._layout()[0], 0)
        ui = json.loads(storage.read_text())["windowsState"]["lastActiveWindow"]["uiState"]
        self.assertEqual(ui["mode"], 0, "maximized")
        self.assertTrue(ui["width"] and ui["height"], "with a size: VS Code ignores a state without one")
        # an empty file gets it too, and other keys are kept; a file that isn't a JSON object is left as it is
        for text, rest in (("", {}), ('{"other": 2}', {"other": 2})):
            storage.write_text(text)
            self.h.maximize_first_window(storage)
            self.assertEqual(json.loads(storage.read_text()), dict(rest, windowsState=self.h.FIRST_WINDOW))
        for raw in (b"not json", b"[]", b'"x"', b'{"other": "\xff"}'):
            storage.write_bytes(raw)
            self.h.maximize_first_window(storage)
            self.assertEqual(storage.read_bytes(), raw)

    # A VS Code used before and closed, with a profile just made in it (a Mac: a company's setup beside the person's
    # own): VS Code gives the first window it opens the last one's state (Sean, 2026-12-24)

    @staticmethod
    def _window(folder: str, **ui: object) -> dict:
        """A window as VS Code keeps one in storage.json."""
        return {"folder": f"file:///home/me/{folder}", "backupPath": f"/home/me/backups/{folder}",
                "uiState": dict({"mode": 1, "x": 100, "y": 80, "width": 900, "height": 640}, **ui)}

    def _after(self, state: dict) -> dict:
        """That windowsState once the first window is to be maximized."""
        storage = self.user / "globalStorage" / "storage.json"
        storage.parent.mkdir(parents=True, exist_ok=True)
        storage.write_text(json.dumps({"theme": "dark", "windowsState": state}))
        self.h.maximize_first_window(storage)
        data = json.loads(storage.read_text())
        self.assertEqual(data["theme"], "dark", "the rest of storage.json kept")
        return data["windowsState"]

    def test_first_window_maximized_on_a_vscode_used_before(self) -> None:
        # the last window's state says maximized, at its place and size; and the last window, which VS Code doesn't list
        # when it was the only one open at the quit, is listed as it was, so that it comes back at its own size
        last = self._window("proj")
        self.assertEqual(self._after({"lastActiveWindow": last, "openedWindows": []}),
                         {"lastActiveWindow": self._window("proj", mode=0), "openedWindows": [last]})

    def test_windows_open_at_the_quit_keep_their_own_state(self) -> None:
        proj, other, third = self._window("proj"), self._window("other", x=200, width=1000), self._window("third")
        state = {"openedWindows": [proj, other, third], "lastPluginDevelopmentHostWindow": self._window("ext")}
        self.assertEqual(self._after(dict(state, lastActiveWindow=other)),
                         dict(state, lastActiveWindow=self._window("other", mode=0, x=200, width=1000)))
        # a last window not among them is added after them, the order VS Code reopens them in
        self.assertEqual(self._after({"lastActiveWindow": other, "openedWindows": [proj, third]})["openedWindows"],
                         [proj, third, other])

    def test_first_window_maximized_after_one_in_full_screen(self) -> None:
        # VS Code opens it at its normal size otherwise (window.restoreFullscreen is off unless set)
        last = self._window("proj", mode=3, display=7)
        self.assertEqual(self._after({"lastActiveWindow": last, "openedWindows": []}),
                         {"lastActiveWindow": self._window("proj", mode=0, display=7), "openedWindows": [last]})

    def test_window_states_left_alone(self) -> None:
        last = self._window("proj")
        storage = self.user / "globalStorage" / "storage.json"
        storage.parent.mkdir(parents=True)
        for state in (
            {"lastActiveWindow": self._window("proj", mode=0), "openedWindows": []},  # maximized already
            # not as VS Code writes it
            {"lastActiveWindow": last}, {"lastActiveWindow": last, "openedWindows": {}}, {"openedWindows": []},
            {"lastActiveWindow": None, "openedWindows": []}, {"lastActiveWindow": "x", "openedWindows": []},
            {"lastActiveWindow": {"folder": "file:///x"}, "openedWindows": []},
            {"lastActiveWindow": {"uiState": [1]}, "openedWindows": []}, {"x": 1}, [], None, "x",
        ):
            with self.subTest(state=state):
                text = json.dumps({"windowsState": state})
                storage.write_text(text)
                self.h.maximize_first_window(storage)
                self.assertEqual(storage.read_text(), text, "not even written again")

    def test_window_state_not_touched_on_a_used_vscode(self) -> None:
        self._make_db({KEY: json.dumps([{"id": "workbench.view.scm", "pinned": True, "visible": True}])})
        storage = self.user / "globalStorage" / "storage.json"
        text = json.dumps({"windowsState": {"lastActiveWindow": self._window("proj"), "openedWindows": []}})
        storage.write_text(text)
        self.assertEqual(self._layout()[0], 2)
        self.assertEqual(storage.read_text(), text, "a VS Code already in use keeps its windows' sizes")

    def test_db_without_pinned_entry_gets_layout(self) -> None:
        db = self._make_db({"other": "x"})
        self.assertTrue(self.h.layout_needed(db))
        self.assertEqual(self._layout()[0], 0)
        self.assertFalse(self.h.layout_needed(db))

    def test_layout_needed_when_db_absent(self) -> None:
        self.assertTrue(self.h.layout_needed(self.user / "globalStorage" / "state.vscdb"))

    def test_existing_layout_is_never_rewritten(self) -> None:
        db = self._make_db({KEY: json.dumps([{"id": "workbench.view.scm", "pinned": True, "visible": True}])})
        before = db.read_bytes()
        code, out = self._layout()
        self.assertEqual(code, 2)
        self.assertTrue(out.strip())
        self.assertEqual(db.read_bytes(), before)

    def test_rerun_is_already_set_even_with_vscode_running(self) -> None:
        self._layout()
        code, out = self._layout(running=True)
        self.assertEqual((code, out.strip()), (0, "already set"))

    def test_engineer_changes_not_rewritten_on_rerun(self) -> None:
        self._layout()
        mine = json.dumps([{"id": "workbench.view.scm", "pinned": True, "visible": True, "order": 0}])
        con = self._db()
        con.execute("UPDATE ItemTable SET value=? WHERE key=?", (mine, KEY))
        con.commit()
        con.close()
        self.assertEqual(self._layout(), (0, "already set\n"))
        con = self._db()
        (value,) = con.execute("SELECT value FROM ItemTable WHERE key=?", (KEY,)).fetchone()
        con.close()
        self.assertEqual(value, mine)

    def test_vscode_running_skips(self) -> None:
        code, out = self._layout(running=True)
        self.assertEqual(code, 2)
        self.assertIn("quit VS Code", out)
        self.assertFalse((self.user / "globalStorage" / "state.vscdb").exists())


class OwnPlaceIconsTests(_Case):
    """A VS Code opened on Agentic Works' own place before the installer's Icons step came to it, as when an earlier run
    stopped half way: VS Code has put its own icons there. The company's take their place, unless the person changed them
    (note 810). The place is the --profile's, or on Linux a VS Code of its own."""

    BAR = ["email", "repos", "ai"]
    SAID = "the company file's activity bar: email, repos, ai\n"
    KEPT = "VS Code already has an icon layout; leaving it as it is.\n"
    VSCODES = ["explorer", "search", "scm", "debug", "extensions", "ai", "email", "jira", "repos", "teams"]
    INSTALL = "0123456789abcdef"

    def setUp(self) -> None:
        super().setUp()
        self.company.parent.mkdir(parents=True)
        self._company({"name": "Acme Works", "activityBar": self.BAR})
        pkg = self.exts / "openai.chatgpt-1.2.3" / "package.json"
        pkg.parent.mkdir(parents=True)
        pkg.write_text(json.dumps({"contributes": {"viewsContainers": {"activitybar": [{"id": "codex"}]}}}))
        self.storage = self.user / "globalStorage" / "storage.json"
        self.storage.parent.mkdir(parents=True)
        self.storage.write_text(json.dumps({  # as VS Code makes a profile: a folder of its own naming
            "userDataProfiles": [{"location": "-3919205c", "name": "Acme Works"}],
            "windowsState": {"lastActiveWindow": {"folder": "file:///home/me/proj", "uiState": {
                "mode": 1, "x": 100, "y": 80, "width": 900, "height": 640}}, "openedWindows": []}}))
        self.db = self.user / "profiles" / "-3919205c" / "globalStorage" / "state.vscdb"
        self.notes = self.home / ".config" / "agentic-works" / "own-choices"
        os.environ.pop("AGENTIC_WORKS_TERMINAL_BIN", None)  # _Case puts the environment back

    def _company(self, data: object) -> None:
        self.company.write_text(json.dumps(data))

    def _entries(self, names: List[str], hidden: List[str] = ()) -> list:
        """The list VS Code keeps when its bar shows names: Claude Code's, Codex's and another extension's icons too."""
        ids = dict(self.h.ACTIVITY_BAR)
        out = [{"id": ids[n], "pinned": True, "visible": False, "order": i} for i, n in enumerate(names)]
        out += [{"id": ids[n], "pinned": False, "visible": False} for n in hidden]
        return out + [{"id": "workbench.view.extension." + n, "pinned": True, "visible": True}
                      for n in ("claude-sidebar", "codex", "other")]

    def _state(self, names: Optional[List[str]] = None, started: bool = True, value: Optional[str] = None) -> None:
        """The place's state.vscdb: those icons (VS Code's own when not said); started: Agentic Works has been in it."""
        names = self.VSCODES if names is None else names
        items = {KEY: json.dumps(self._entries(names)) if value is None else value}
        if started:
            items["agenticworks.agentic-works"] = json.dumps({"agenticWorks.installId": self.INSTALL, "x": 1})
        self.db.parent.mkdir(parents=True, exist_ok=True)
        if self.db.exists():
            self.db.unlink()
        con = sqlite3.connect(str(self.db))
        con.execute("CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")
        con.executemany("INSERT INTO ItemTable (key, value) VALUES (?, ?)", list(items.items()))
        con.commit()
        con.close()

    def _notes(self, record: Optional[dict] = None, lock: Optional[dict] = None) -> None:
        """What Agentic Works keeps of this install (src/companyChoices.js): its record, and its waiting helper's lock."""
        self.notes.mkdir(parents=True, exist_ok=True)
        for ext, data in (("json", record), ("lock", lock)):
            kept = self.notes / f"{self.INSTALL}.{ext}"
            if kept.exists():
                kept.unlink()
            if data is not None:
                kept.write_text(json.dumps(data))

    def _run(self, *before: str, running: bool = False) -> Tuple[int, str]:
        with mock.patch.object(self.h, "vscode_running", return_value=running):
            return self.run_cli(*(before or ("--profile", "Acme Works")), "vscode-layout")

    def _value(self, key: str) -> object:
        con = sqlite3.connect(str(self.db))
        row = con.execute("SELECT value FROM ItemTable WHERE key=?", (key,)).fetchone()
        con.close()
        return json.loads(row[0]) if row else None

    def _put(self, key: str, value: object) -> None:
        con = sqlite3.connect(str(self.db))
        con.execute("INSERT INTO ItemTable (key, value) VALUES (?, ?)", (key, json.dumps(value)))
        con.commit()
        con.close()

    def _assert_the_companys(self) -> None:
        entries = self._value(KEY)
        ids = dict(self.h.ACTIVITY_BAR)
        self.assertEqual([e["id"] for e in entries if e["pinned"]],
                         [ids[n] for n in self.BAR] + ["workbench.view.extension.other"],
                         "the company's, in its order, and another extension's as it was")
        self.assertEqual({e["id"] for e in entries if not e["pinned"]},
                         {vid for n, vid in self.h.ACTIVITY_BAR if n not in self.BAR}
                         | set(self.h.VENDOR_VIEWLETS) | {"workbench.view.extension.codex"})
        self.assertEqual(len(entries), len({e["id"] for e in entries}), "each once")

    def _assert_left(self, *before: str) -> None:
        def files() -> dict:
            return {p: p.read_bytes() for p in [self.db] + list(self.notes.glob("*"))}

        was = files()
        for running in (False, True):  # with VS Code open, no word of quitting it: a rerun would leave them too
            self.assertEqual(self._run(*before, running=running), (2, self.KEPT))
        self.assertEqual(files(), was)

    def test_vscodes_own_icons_give_way(self) -> None:
        self._state(self.VSCODES[:5], started=False)  # Agentic Works' own icons come with its first start
        windows = self.storage.read_text()
        self.assertEqual(self._run(), (0, self.SAID))
        self._assert_the_companys()
        self.assertIn("workbench.action.splitEditor", self._value("menu.hiddenCommands")["EditorTitle"])
        self.assertEqual(self._value("workbench.panel.pinnedPanels"),
                         [{"id": "workbench.panel.repl", "pinned": False, "visible": False}])
        self.assertEqual(self.storage.read_text(), windows, "its windows have been open: they keep their size")
        # written once: what the person changes from here on stays
        self._put(KEY, self._entries(["scm"]))
        self.assertEqual(self._run(), (0, "already set\n"))
        self.assertEqual(self._value(KEY), self._entries(["scm"]))

    def test_an_entry_it_doesnt_know_stays(self) -> None:
        odd = [None, "x", {"id": 7}, {"id": ["x"], "pinned": True}, {"id": {}}, {"id": "remote", "pinned": False}]
        self._state(started=False, value=json.dumps(self._entries(self.VSCODES) + odd))
        self.assertEqual(self._run(), (0, self.SAID))
        self.assertEqual(self._value(KEY)[-len(odd):], odd)

    def test_they_give_way_once_agentic_works_has_started_there_too(self) -> None:
        waiting = {"pid": 4242, "wanted": self.BAR, "expect": self.VSCODES}
        companys, vscodes, older = ({"written": {"activityBar": names}} for names in (self.BAR, self.VSCODES, ["ai"]))
        for why, shows, record, lock in (
            ("its helper waits for VS Code to quit, or gave up", self.VSCODES, companys, waiting),
            ("its helper couldn't start", self.VSCODES, vscodes, None),
            ("its helper wrote them, and left Claude Code's and Codex's", self.BAR, companys, None),
            ("the company has named others since", self.VSCODES, older, waiting),
            ("the person put them as the company's now are", self.BAR, older, None),
            ("noted as theirs, put as the company's since", self.BAR, dict(older, chosen={"activityBar": ["scm"]}), None),
            ("a record of other choices", self.VSCODES, {"chosen": {"workbench.statusBar.visible": True}}, None),
            ("a record that isn't one", self.VSCODES, [], None),
            ("no record left", self.VSCODES, None, None),
        ):
            with self.subTest(why):
                self._state(shows)
                self._notes(record, lock)
                self.assertEqual(self._run(), (0, self.SAID))
                self._assert_the_companys()

    def test_an_id_that_isnt_one_is_none(self) -> None:
        """Agentic Works makes a new one then, whose record starts empty (installOf in src/companyChoices.js)."""
        theirs = {"chosen": {"activityBar": self.VSCODES}}
        for install in (f"../own-choices/{self.INSTALL}", self.INSTALL + "0", 7, None):
            with self.subTest(install):
                self._state()
                self._put("agenticworks.agentic-works", {"agenticWorks.installId": install})
                self._notes(theirs)
                (self.notes / f"{self.INSTALL}0.json").write_text(json.dumps(theirs))
                self.assertEqual(self._run(), (0, self.SAID))
                self._assert_the_companys()

    def test_what_it_wrote_is_noted_as_agentic_works_own(self) -> None:
        """As Agentic Works notes its own writes (noteChange in src/companyChoices.js): else its next start, when that goes
        by a newer company file, would take the icons for the person's."""
        record, others = self.notes / f"{self.INSTALL}.json", {"workbench.statusBar.visible": True}
        for why, shows, chosen in (("VS Code's own", self.VSCODES, others),
                                   ("the person's before", self.BAR, dict(others, activityBar=["scm"]))):
            with self.subTest(why):
                self._state(shows)
                self._notes({"userDir": "/u", "chosen": chosen, "written": dict(others, activityBar=self.VSCODES)})
                record.chmod(0o600)
                self.assertEqual(self._run(), (0, self.SAID))
                self.assertEqual(json.loads(record.read_text()), {
                    "userDir": "/u", "chosen": others, "written": dict(others, activityBar=self.BAR)})
                self.assertEqual(record.stat().st_mode & 0o777, 0o600)
        self._state()
        self._notes({"written": {"activityBar": self.VSCODES}})
        err = io.StringIO()
        with mock.patch.object(self.h, "_write_atomic", side_effect=OSError("no space")), contextlib.redirect_stderr(err):
            self.assertEqual(self._run(), (0, self.SAID), "the icons are in all the same")
        self._assert_the_companys()
        self.assertEqual(err.getvalue(), f"agentic-works-install-helper: {record}: no space\n")
        self._state()
        self._notes()
        self.assertEqual(self._run(), (0, self.SAID))
        self.assertEqual(list(self.notes.iterdir()), [], "none kept: none made")

    def test_icons_arranged_before_anything_was_noted_stay(self) -> None:
        """Where Agentic Works noted nothing of them (it never started there, or couldn't read them), only icons as VS Code
        lays them out in a new place are taken for VS Code's own: the place may be one somebody has used before."""
        five = self.VSCODES[:5]
        for why, shows, hidden in (
            ("one hidden", five[:4], five[4:]),
            ("one gone", five[1:], []),
            ("one moved", five[1:] + five[:1], []),
            ("a part's first", ["ai"] + five, []),
            ("a part's before the last of them", five[:4] + ["ai"] + five[4:], []),
            ("a part's hidden", five + ["email"], ["ai"]),
            ("all hidden", [], five),
        ):
            for started, record in ((False, None), (True, None), (True, {"chosen": {}, "written": {"x": 1}})):
                with self.subTest(why, started=started, record=record):
                    self._state(started=started, value=json.dumps(self._entries(shows, hidden)))
                    self._notes(record)
                    self._assert_left()

    def test_icons_the_person_changed_stay(self) -> None:
        moved = ["search", "explorer"] + self.VSCODES[2:]
        written, older = {"written": {"activityBar": self.BAR}}, {"written": {"activityBar": ["ai"]}}
        waiting = {"pid": 4242, "wanted": self.BAR, "expect": self.VSCODES}
        for why, shows, record, lock in (
            ("noted as theirs", self.VSCODES, dict(written, chosen={"activityBar": self.VSCODES}), None),
            ("noted as none", [], dict(written, chosen={"activityBar": []}), None),
            ("noted as theirs, the company's before", ["ai"], dict(older, chosen={"activityBar": ["ai"]}), None),
            ("noted as none, now the company's before", ["ai"], dict(older, chosen={"activityBar": []}), None),
            ("one hidden while the helper waited", self.VSCODES[1:], written, waiting),
            ("one moved while it waited", moved, written, waiting),
            ("found changed by the helper", self.VSCODES, written, dict(waiting, skipped=True, found=self.VSCODES)),
            ("all hidden, no helper", [], written, None),
            ("one added to the company's", self.BAR + ["scm"], written, None),
            ("the company's in another order", self.BAR[::-1], written, None),
        ):
            with self.subTest(why):
                self._state(shows)
                self._notes(record, lock)
                self._assert_left()

    def test_icons_that_cant_be_read_stay(self) -> None:
        for value in ("not json", '"x"', "{}", "null"):
            with self.subTest(value):
                self._state(value=value)
                self._assert_left()

    def test_without_a_companys_icons_they_stay(self) -> None:
        for data in ({"name": "Acme Works"}, {"name": "Acme Works", "activityBar": ["Explorer"]},
                     {"activityBar": self.BAR}):
            with self.subTest(data):
                self._state(started=False)
                self._company(data)
                self._assert_left()

    def test_the_persons_own_vscode_keeps_its_icons(self) -> None:
        self.db = self.storage.parent / "state.vscdb"
        self._state(started=False)
        was = self.db.read_bytes()
        for running in (False, True):
            with mock.patch.object(self.h, "vscode_running", return_value=running):
                self.assertEqual(self.run_cli("vscode-layout"), (2, self.KEPT))
        self.assertEqual(self.db.read_bytes(), was)

    def test_a_vscode_of_its_own_on_linux(self) -> None:
        self.db = self.storage.parent / "state.vscdb"
        self._state(started=False)
        with mock.patch.dict("os.environ", {"AGENTIC_WORKS_TERMINAL_BIN": "/home/me/.local/share/agentic-works/acme/bin"}), \
                mock.patch.object(self.h, "vscode_running", return_value=False):
            self.assertEqual(self.run_cli("vscode-layout"), (0, self.SAID))
        self._assert_the_companys()

    def test_with_vscode_open_it_says_to_quit_it(self) -> None:
        self._state()
        was = self.db.read_bytes()
        self.assertEqual(self._run(running=True), (2, "VS Code is running: quit VS Code and rerun.\n"))
        self.assertEqual(self.db.read_bytes(), was)

    def test_the_icons_a_list_shows(self) -> None:
        """As src/activity-bar.py reads it, too: test/installerIcons.test.js."""
        for entries, names in (
            (self._entries(self.VSCODES), self.VSCODES),
            (self._entries(["teams", "ai"], ["scm", "jira"]), ["teams", "ai"]),
            (self._entries(["ai"]) + self._entries(["ai", "scm"]), ["ai", "scm"]),
            ([None, "x", {}, {"id": 7, "pinned": True}, {"id": ["x"], "pinned": True}], []),
            ([{"id": "workbench.view.scm", "pinned": 1}, {"id": "workbench.view.debug"}], []),
        ):
            with self.subTest(names):
                self.assertEqual(self.h.shown_icons(entries), names)

    def test_the_company_file_is_the_one_agentic_works_reads(self) -> None:
        """src/company.js, companyFile: the copy taken from a published file's address goes before the installer's own."""
        kept = self.home / ".config" / "agentic-works"
        with mock.patch.dict("os.environ"):
            del os.environ["AGENTIC_WORKS_COMPANY_FILE"]
            self.assertEqual(self.h.company_file(), kept / "company.json")
            (kept / "company").mkdir(parents=True)
            self.assertEqual(self.h.company_file(), kept / "company.json", "a folder with no company file in it")
            (kept / "company" / "company.json").write_text("{}")
            self.assertEqual(self.h.company_file(), kept / "company" / "company.json")
        self.assertEqual(self.h.company_file(), self.company, "AGENTIC_WORKS_COMPANY_FILE before both")


class NoOnboardingTests(_Case):
    """`vscode-no-onboarding`: VS Code's first-launch welcome (its Copilot sign-in) off, in the user's own settings.json
    (2026-11-27). The setting is application-wide, read only from there; with VS Code open, the window that makes a
    profile starts before the profile has settings, and on VS Code's very first launch showed the welcome."""

    KEY = "workbench.welcomePage.experimentalOnboarding"

    def test_added_to_the_users_own_settings(self) -> None:
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}\n')
        code, out = self.run_cli("--profile", "Acme Works", "vscode-no-onboarding")
        self.assertEqual((code, out.strip()), (0, "added"))
        self.assertEqual(json.loads((self.user / "settings.json").read_text()), {"editor.fontSize": 15, self.KEY: False})

    def test_a_value_there_is_kept(self) -> None:
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text(json.dumps({self.KEY: True}))
        code, out = self.run_cli("vscode-no-onboarding")
        self.assertEqual((code, out.strip()), (0, "already set"))
        self.assertEqual(json.loads((self.user / "settings.json").read_text()), {self.KEY: True})

    def test_no_settings_file(self) -> None:
        code, out = self.run_cli("vscode-no-onboarding")
        self.assertEqual((code, out.strip()), (0, "added"))
        self.assertEqual(json.loads((self.user / "settings.json").read_text()), {self.KEY: False})

    def test_jsonc_left_alone(self) -> None:
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{ // mine\n}\n')
        code, _ = self.run_cli("vscode-no-onboarding")
        self.assertNotEqual(code, 0)
        self.assertEqual((self.user / "settings.json").read_text(), '{ // mine\n}\n')


class AiIconTests(_Case):
    """`ai-icon`: the company's own mark on the AI activity bar (note 101). Its company file's icons.ai is copied over
    each installed Agentic Works' parts/agents/media/ai.svg before VS Code starts, as Agentic Works does at each start;
    nothing is printed when the company names none, so the installer shows no line for it."""

    BIRD = b"<svg><!-- the bird --></svg>\n"
    BLACK, WHITE = b"<svg>black</svg>", b"<svg>white</svg>"
    BAD = "the company file's icons.ai isn't an .svg file beside it, or { light, dark } of them\n"

    def setUp(self) -> None:
        super().setUp()
        self.company.parent.mkdir(parents=True)
        (self.company.parent / "mark-black.svg").write_bytes(self.BLACK)
        (self.company.parent / "mark-white.svg").write_bytes(self.WHITE)
        (self.company.parent / "mark.png").write_bytes(b"\x89PNG")

    def installed(self, version: str) -> Path:
        """An installed Agentic Works of that version, its AI icon the bird it ships."""
        icon = self.exts / ("agenticworks.agentic-works-" + version) / "parts" / "agents" / "media" / "ai.svg"
        icon.parent.mkdir(parents=True)
        icon.write_bytes(self.BIRD)
        return icon

    def write_company(self, **fields: object) -> None:
        self.company.write_text(json.dumps({"name": "Acme Works", **fields}))

    def test_the_audio_extension_is_not_agentic_works(self) -> None:
        """Agentic Works Audio's folder starts with Agentic Works' own id; it isn't Agentic Works."""
        audio = self.exts / "agenticworks.agentic-works-audio-1.0.0"
        audio.mkdir(parents=True)
        self.write_company(icons={"ai": "mark-black.svg"})
        self.assertEqual(self.run_cli("ai-icon"), (2, f"Agentic Works isn't installed in {self.exts}\n"))

    def test_the_light_file_over_each_installed_icon(self) -> None:
        old, new = self.installed("1.2.2"), self.installed("1.2.3-linux-x64")
        new.chmod(0o644)
        self.write_company(icons={"ai": {"light": "mark-black.svg", "dark": "mark-white.svg"}})
        self.assertEqual(self.run_cli("ai-icon"), (0, "the company's mark, mark-black.svg\n"))
        self.assertEqual([old.read_bytes(), new.read_bytes()], [self.BLACK, self.BLACK])
        self.assertEqual(new.stat().st_mode & 0o777, 0o644, "the file's mode is kept")
        self.assertEqual(self.run_cli("ai-icon"), (0, "already set\n"))

    def test_one_file_a_home_path_or_a_full_one(self) -> None:
        icon = self.installed("1.2.3")
        home = self.tmp / "home"
        (home / "marks").mkdir(parents=True)
        (home / "marks" / "mine.svg").write_bytes(b"<svg>home</svg>")
        with mock.patch.dict("os.environ", {"HOME": str(home)}):
            self.write_company(icons={"ai": "~/marks/mine.svg"})
            self.assertEqual(self.run_cli("ai-icon"), (0, "the company's mark, mine.svg\n"))
        self.assertEqual(icon.read_bytes(), b"<svg>home</svg>")
        self.write_company(icons={"ai": str(self.company.parent / "mark-white.svg")})
        self.assertEqual(self.run_cli("ai-icon")[0], 0)
        self.assertEqual(icon.read_bytes(), self.WHITE)

    def test_nothing_named_says_nothing(self) -> None:
        """No company file, one Agentic Works doesn't read (no JSON object with a name), or no icons.ai in it."""
        icon = self.installed("1.2.3")
        self.assertEqual(self.run_cli("ai-icon"), (0, ""))
        for text in ("not JSON", '["a list"]', '{"icons": {"ai": "mark-black.svg"}}', '{"name": "Acme Works"}',
                     '{"name": "Acme Works", "icons": {"claude": "mark-black.svg"}}'):
            self.company.write_text(text)
            self.assertEqual(self.run_cli("ai-icon"), (0, ""), text)
        self.assertEqual(icon.read_bytes(), self.BIRD)

    def test_a_bad_entry_is_skipped_with_why(self) -> None:
        """What Agentic Works drops (src/company.js): an .svg only, both files there."""
        icon = self.installed("1.2.3")
        for ai in ("mark.png", "missing.svg", "", 7, {"light": "mark-black.svg"},
                   {"light": "mark-black.svg", "dark": "mark.png"}):
            self.write_company(icons={"ai": ai})
            self.assertEqual(self.run_cli("ai-icon"), (2, self.BAD), ai)
        self.assertEqual(icon.read_bytes(), self.BIRD)

    def test_no_agentic_works_to_put_it_in(self) -> None:
        """None installed, or only one older than the company's icon (no ai.svg), which is left as it is."""
        self.write_company(icons={"ai": "mark-black.svg"})
        self.assertEqual(self.run_cli("ai-icon"), (2, f"Agentic Works isn't installed in {self.exts}\n"))
        old = self.exts / "agenticworks.agentic-works-1.2.1" / "parts" / "agents" / "media"
        old.mkdir(parents=True)
        (old / "perch.svg").write_bytes(self.BIRD)
        self.assertEqual(self.run_cli("ai-icon"), (2, "the Agentic Works installed here is too old to show it\n"))
        new = self.installed("1.2.3")
        self.assertEqual(self.run_cli("ai-icon")[0], 0)
        self.assertEqual(new.read_bytes(), self.BLACK)
        self.assertFalse((old / "ai.svg").exists())

    @unittest.skipIf(os.geteuid() == 0, "root writes into a read-only folder all the same")
    def test_a_folder_it_cannot_write_is_an_error(self) -> None:
        icon = self.installed("1.2.3")
        self.write_company(icons={"ai": "mark-black.svg"})
        icon.parent.chmod(0o555)
        self.addCleanup(icon.parent.chmod, 0o755)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(self.run_cli("ai-icon")[0], 1)
        self.assertIn("ai.svg", err.getvalue())
        self.assertEqual(icon.read_bytes(), self.BIRD)


class ProfileTests(_Case):
    """--profile NAME: a VS Code profile of its own (a company's, beside the user's own); `vscode-profile NAME` makes
    it, and the settings and layout then go into its folder rather than the user's."""

    def _storage(self) -> Path:
        return self.user / "globalStorage" / "storage.json"

    def _profiles(self) -> list:
        return json.loads(self._storage().read_text()).get("userDataProfiles", [])

    def _make(self, name: str = "Acme Works", running: bool = False) -> Tuple[int, str]:
        with mock.patch.object(self.h, "vscode_running", return_value=running):
            return self.run_cli("vscode-profile", name)

    def _dir(self, name: str = "Acme Works") -> Path:
        (entry,) = [p for p in self._profiles() if p["name"] == name]
        return self.user / "profiles" / entry["location"]

    def test_made_with_the_users_settings_keybindings_and_snippets(self) -> None:
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}\n')
        (self.user / "keybindings.json").write_text('[{"key": "ctrl+k"}]\n')
        (self.user / "snippets").mkdir()
        (self.user / "snippets" / "py.json").write_text("{}")
        self._storage().parent.mkdir(parents=True)
        self._storage().write_text(json.dumps({"theme": "dark", "userDataProfiles": [{"location": "abc", "name": "Mine"}]}))
        code, out = self._make()
        self.assertEqual((code, out.strip()), (0, "made, with your settings"))
        self.assertEqual(json.loads(self._storage().read_text())["theme"], "dark", "the rest of storage.json kept")
        self.assertEqual([p["name"] for p in self._profiles()], ["Mine", "Acme Works"])
        folder = self._dir()
        self.assertEqual((folder / "settings.json").read_text(), '{"editor.fontSize": 15}\n')
        self.assertEqual((folder / "keybindings.json").read_text(), '[{"key": "ctrl+k"}]\n')
        self.assertEqual((folder / "snippets" / "py.json").read_text(), "{}")
        self.assertEqual((self.user / "settings.json").read_text(), '{"editor.fontSize": 15}\n', "the user's own untouched")

    def test_made_on_a_vscode_never_started(self) -> None:
        code, out = self._make()
        self.assertEqual((code, out.strip()), (0, "made"))
        self.assertTrue(self._dir().is_dir())

    def test_there_already_is_left_alone(self) -> None:
        self._make()
        folder = self._dir()
        (folder / "settings.json").write_text('{"mine": 1}')
        (self.user / "settings.json").write_text('{"theirs": 2}')
        self.assertEqual(self._make(running=True), (0, "already set\n"), "even with VS Code running")
        self.assertEqual((folder / "settings.json").read_text(), '{"mine": 1}')
        self.assertEqual(len(self._profiles()), 1)

    def test_vscode_running_skips(self) -> None:
        # a running VS Code rewrites storage.json from memory: a profile written beside it is lost (tried, 2026-11-27)
        code, out = self._make(running=True)
        self.assertEqual(code, 2)
        self.assertIn("VS Code is running", out)
        self.assertFalse(self._storage().exists())

    def test_two_names_get_two_folders(self) -> None:
        self._make("Acme Works")
        self._make("Other")
        self.assertNotEqual(self._dir("Acme Works"), self._dir("Other"))

    def test_storage_that_isnt_json_is_an_error(self) -> None:
        self._storage().parent.mkdir(parents=True)
        self._storage().write_text("not json")
        self.assertEqual(self._make()[0], 1)
        self.assertEqual(self._storage().read_text(), "not json")

    def test_settings_go_into_the_profile(self) -> None:
        self._make()
        self.assertEqual(self.run_cli("--profile", "Acme Works", "vscode-settings")[0], 0)
        self.assertIn("workbench.startupEditor", json.loads((self._dir() / "settings.json").read_text()))
        self.assertFalse((self.user / "settings.json").exists(), "the user's own settings untouched")

    def test_each_profile_remembers_its_own_settings(self) -> None:
        for name in ("Acme Works", "Other"):
            self._make(name)
            self.run_cli("--profile", name, "vscode-settings")
        one, other = (self._dir(name) / "settings.json" for name in ("Acme Works", "Other"))
        left = {k: v for k, v in self.LOOK.items() if k != "workbench.statusBar.visible"}
        one.write_text(json.dumps(left))  # the status bar turned back on in this one
        self.assertEqual(self.run_cli("--profile", "Acme Works", "vscode-settings"), (0, "already set\n"))
        self.assertEqual(json.loads(one.read_text()), left)
        self.assertEqual(json.loads(other.read_text()), self.LOOK)
        # the user's own, never written before, gets the whole look
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}')
        self.assertEqual(self.run_cli("vscode-settings"), (0, ""))
        want = dict(self.LOOK, **{"editor.fontSize": 15})
        self.assertEqual(json.loads((self.user / "settings.json").read_text()), want)

    def test_a_status_bar_noted_as_the_persons_stays_in_a_profile_too(self) -> None:
        # Agentic Works is told of VS Code's User folder, whichever profile its window is on (note 822)
        self._make()
        (self._dir() / "settings.json").write_text('{"editor.fontSize": 15}')
        self.note_choices({"userDir": str(self.user), "chosen": {"workbench.statusBar.visible": True}}, "0" * 16)
        self.assertEqual(self.run_cli("--profile", "Acme Works", "vscode-settings"), (0, ""))
        self.assertNotIn("workbench.statusBar.visible", json.loads((self._dir() / "settings.json").read_text()))

    def test_layout_goes_into_the_profile(self) -> None:
        self._make()
        with mock.patch.object(self.h, "vscode_running", return_value=False):
            self.assertEqual(self.run_cli("--profile", "Acme Works", "vscode-layout")[0], 0)
        self.assertTrue(self.h.layout_recorded(self._dir() / "globalStorage" / "state.vscdb"))
        self.assertFalse((self.user / "globalStorage" / "state.vscdb").exists())

    def test_a_new_profiles_first_window_is_maximized_once(self) -> None:
        # in a VS Code used before, whose last window's state the next first window takes (LayoutTests)
        used = {"lastActiveWindow": {"folder": "file:///home/me/proj", "uiState": {
            "mode": 1, "x": 100, "y": 80, "width": 900, "height": 640}}, "openedWindows": []}

        def use() -> None:  # VS Code, quit, writes what its windows were
            data = json.loads(self._storage().read_text()) if self._storage().exists() else {}
            self._storage().parent.mkdir(parents=True, exist_ok=True)
            self._storage().write_text(json.dumps(dict(data, windowsState=used)))

        def layout(name: str = "Acme Works", running: bool = False) -> Tuple[int, int]:
            with mock.patch.object(self.h, "vscode_running", return_value=running):
                code = self.run_cli("--profile", name, "vscode-layout")[0]
            return code, json.loads(self._storage().read_text())["windowsState"]["lastActiveWindow"]["uiState"]["mode"]

        use()
        self._make()
        self.assertEqual(layout(running=True), (2, 1), "VS Code, running, would write over it")
        self.assertEqual(layout(), (0, 0), "maximized")
        self.assertEqual([p["name"] for p in self._profiles()], ["Acme Works"], "the rest of storage.json kept")
        use()
        self.assertEqual(layout(), (0, 1), "once: a rerun leaves the size the last window had")
        self._make("Other")
        self.assertEqual(layout("Other"), (0, 0), "another new profile's first window, maximized too")

    def test_fill_copies_the_users_files_into_a_profile_vscode_made(self) -> None:
        # VS Code, open, makes the profile itself (with an empty settings.json); the user's files go in after
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}')
        (self.user / "keybindings.json").write_text("[1]")
        self._storage().parent.mkdir(parents=True)
        self._storage().write_text(json.dumps({"userDataProfiles": [{"location": "-3919205c", "name": "Acme Works"}]}))
        folder = self.user / "profiles" / "-3919205c"
        folder.mkdir(parents=True)
        (folder / "settings.json").write_text("{}\n")
        (folder / "keybindings.json").write_text('[{"key": "mine"}]')
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill"), (0, "filled\n"))
        self.assertEqual((folder / "settings.json").read_text(), '{"editor.fontSize": 15}', "an empty one is replaced")
        self.assertEqual((folder / "keybindings.json").read_text(), '[{"key": "mine"}]', "one with something is kept")
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill"), (0, "already set\n"))
        self.assertEqual(self.run_cli("vscode-profile", "Nope", "--fill")[0], 1)

    def test_a_profile_not_made_is_an_error(self) -> None:
        code = self.run_cli("--profile", "Acme Works", "vscode-settings")[0]
        self.assertEqual(code, 1)
        self.assertFalse((self.user / "settings.json").exists())

    # ---- --fill --look --wait: beside the window VS Code, open, makes the profile in -------------------------------

    LOOK = {
        "chat.disableAIFeatures": True,
        "workbench.startupEditor": "none",
        "workbench.secondarySideBar.defaultVisibility": "hidden",
        "workbench.activityBar.location": "top",
        "workbench.editor.enablePreview": False,
        "workbench.editor.closeEmptyGroups": False,
        "workbench.statusBar.visible": False,
        "workbench.layoutControl.enabled": False,
        "workbench.editor.doubleClickTabToToggleEditorGroupSizes": "maximize",
    }

    def _list(self, location: str = "-3919205c", name: str = "Acme Works") -> None:
        """What VS Code does last when it makes a profile: its line in storage.json."""
        storage = self._storage()
        storage.parent.mkdir(parents=True, exist_ok=True)
        data = json.loads(storage.read_text()) if storage.exists() else {}
        data["userDataProfiles"] = data.get("userDataProfiles", []) + [{"location": location, "name": name}]
        tmp = storage.with_name("storage.json.vsctmp")
        tmp.write_text(json.dumps(data))
        os.replace(str(tmp), str(storage))

    def _meanwhile(self, steps) -> None:
        """Run steps beside the helper, as VS Code makes a profile while the helper waits for it."""
        thread = threading.Thread(target=steps)
        thread.start()
        self.addCleanup(thread.join)

    def _wait_fill(self, seconds: str = "5", *more: str) -> Tuple[int, str]:
        return self.run_cli("vscode-profile", "Acme Works", "--fill", "--look", "--wait", seconds, *more)

    def test_look_goes_in_with_the_users_settings(self) -> None:
        self.user.mkdir(parents=True)
        mine = '{"editor.fontSize": 15, "workbench.activityBar.location": "default"}'
        (self.user / "settings.json").write_text(mine)
        self._list()
        folder = self.user / "profiles" / "-3919205c"
        folder.mkdir(parents=True)
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill", "--look"), (0, "filled\n"))
        want = dict(self.LOOK, **{"editor.fontSize": 15, "workbench.activityBar.location": "default"})
        self.assertEqual(json.loads((folder / "settings.json").read_text()), want, "a value of the user's is kept")
        self.assertEqual((self.user / "settings.json").read_text(), mine, "the user's own untouched")
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill", "--look"), (0, "already set\n"))

    def test_look_alone_when_the_user_has_no_settings(self) -> None:
        self._list()
        folder = self.user / "profiles" / "-3919205c"
        folder.mkdir(parents=True)
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill", "--look"), (0, "look set\n"))
        self.assertEqual(json.loads((folder / "settings.json").read_text()), self.LOOK)

    def test_look_leaves_settings_with_comments_as_they_are(self) -> None:
        self.user.mkdir(parents=True)
        raw = b'{\n  // mine\n  "x": "caf\xe9"\n}\n'
        (self.user / "settings.json").write_bytes(raw)
        self._list()
        folder = self.user / "profiles" / "-3919205c"
        folder.mkdir(parents=True)
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill", "--look"), (0, "filled\n"))
        self.assertEqual((folder / "settings.json").read_bytes(), raw)

    def test_wait_gives_the_new_profile_its_settings_before_vscode_lists_it(self) -> None:
        # the window reads its profile's settings once, about 0.1 s after the profile is listed, and misses a file
        # written later until it is written again (VS Code 1.129, 2026-11-28): they go in when the folder appears
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}')
        folder = self.user / "profiles" / "-3919205c"
        seen = []  # type: List[str]

        def vscode() -> None:
            time.sleep(0.05)
            folder.mkdir(parents=True)
            time.sleep(0.3)
            seen.append((folder / "settings.json").read_text() if (folder / "settings.json").exists() else "null")
            self._list()

        self._meanwhile(vscode)
        self.assertEqual(self._wait_fill(), (0, "filled\n"))
        want = dict(self.LOOK, **{"editor.fontSize": 15})
        self.assertEqual(json.loads(seen[0]), want, "there before the profile was listed")
        self.assertEqual(json.loads((folder / "settings.json").read_text()), want)

    def test_wait_takes_its_settings_back_from_a_folder_that_isnt_the_profiles(self) -> None:
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}')
        other, folder = self.user / "profiles" / "other", self.user / "profiles" / "-3919205c"
        seen = []  # type: List[bool]

        def vscode() -> None:
            other.mkdir(parents=True)  # another profile, being made beside ours
            time.sleep(0.3)
            seen.append((other / "settings.json").exists())
            folder.mkdir()
            self._list()

        self._meanwhile(vscode)
        self.assertEqual(self._wait_fill(), (0, "filled\n"))
        self.assertEqual(seen, [True], "written early, into the one new folder")
        self.assertFalse((other / "settings.json").exists(), "and taken back")
        self.assertEqual(json.loads((folder / "settings.json").read_text()), dict(self.LOOK, **{"editor.fontSize": 15}))

    def test_wait_leaves_a_file_changed_since_it_wrote_it(self) -> None:
        other, folder = self.user / "profiles" / "other", self.user / "profiles" / "-3919205c"

        def vscode() -> None:
            other.mkdir(parents=True)
            for _ in range(300):
                if (other / "settings.json").exists():
                    break
                time.sleep(0.01)
            (other / "settings.json").write_text('{"theirs": 1}')
            folder.mkdir()
            self._list()

        self._meanwhile(vscode)
        self.assertEqual(self._wait_fill()[0], 0)
        self.assertEqual((other / "settings.json").read_text(), '{"theirs": 1}')

    def test_the_new_profiles_folder_is_the_one_unlisted_and_new(self) -> None:
        profiles = self.user / "profiles"
        self.assertIsNone(self.h._new_profile_folder(set(), 0), "no profiles yet")
        (profiles / "listed").mkdir(parents=True)
        (profiles / "new").mkdir()
        (profiles / "a-file").write_text("")
        now = time.time()
        self.assertEqual(self.h._new_profile_folder({"listed"}, now - 5), profiles / "new")
        self.assertIsNone(self.h._new_profile_folder({"listed"}, now + 60), "an old folder nobody lists isn't it")
        self.assertIsNone(self.h._new_profile_folder(set(), now - 5), "two: which is anyone's guess")
        self.assertIsNone(self.h._new_profile_folder({"listed", "new"}, now - 5))

    def test_wait_gives_up_when_vscode_makes_no_profile(self) -> None:
        self.user.mkdir(parents=True)
        (self.user / "settings.json").write_text('{"editor.fontSize": 15}')
        stray = self.user / "profiles" / "stray"
        stray.mkdir(parents=True)
        self.assertEqual(self._wait_fill("0.2"), (2, "VS Code didn't make it\n"))
        self.assertFalse((stray / "settings.json").exists(), "what it wrote early is taken back")

    def test_wait_reads_past_a_storage_json_vscode_is_writing(self) -> None:
        self._storage().parent.mkdir(parents=True)
        self._storage().write_text('{"userDataProf')
        folder = self.user / "profiles" / "-3919205c"

        def vscode() -> None:
            time.sleep(0.1)
            folder.mkdir(parents=True)
            self._storage().write_text(json.dumps({"userDataProfiles": [{"location": "-3919205c", "name": "Acme Works"}]}))

        self._meanwhile(vscode)
        self.assertEqual(self.run_cli("vscode-profile", "Acme Works", "--fill", "--wait", "5"), (0, "already set\n"))

    def test_wait_on_a_profile_already_there_fills_it_at_once(self) -> None:
        self._make()
        started = time.monotonic()
        self.assertEqual(self._wait_fill("30"), (0, "look set\n"))
        self.assertLess(time.monotonic() - started, 5)
        self.assertEqual(json.loads((self._dir() / "settings.json").read_text()), self.LOOK)


if __name__ == "__main__":
    unittest.main()
