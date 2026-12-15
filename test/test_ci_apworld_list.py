"""The CI apworld allowlist and pins (scripts/lib/ci_apworld_list.py), and the scripts that read them."""

import contextlib
import copy
import csv
import hashlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from scripts import generate_apworld_mapping, install_apworlds
from scripts.lib import ci_apworld_list as lists

ROOT = Path(__file__).resolve().parent.parent
MAPPING = ROOT / "scripts" / "data" / "apworld-spreadsheet-mapping.json"
SHEET = ROOT / "docs" / "json" / "archipelago-games-sheet" / "playable_worlds.csv"
COMBINED = ROOT / "scripts" / "data" / "apworld-combined-data.json"
WORKFLOWS = ("test-all-sequential.yml", "test-ut-fuzz.yml", "test-spoiler-fuzz.yml")


def world(world_id, after_dark=False, title=None):
    return {"title": title or world_id, "installed": False, "after_dark": after_dark, "sort": 0,
            "latest_version": SimpleNamespace(id=world_id)}


class TestCommittedLists(unittest.TestCase):
    def setUp(self):
        self.allowlist = lists.load_allowlist()
        self.pins = lists.load_pins(self.allowlist)
        self.mapping = json.loads(MAPPING.read_text(encoding="utf-8"))

    def test_every_allowlisted_apworld_is_stable_in_the_mapping(self):
        self.assertTrue(self.allowlist)
        self.assertEqual(lists.ci_apworld_ids(self.mapping, self.allowlist), set(self.allowlist))

    def test_no_allowlisted_game_is_18_plus_in_the_sheet(self):
        # The mapping does not carry the column, so this reads the sheet snapshot the mapping was made from
        with open(SHEET, encoding="utf-8", newline="") as f:
            rows = list(csv.reader(f))
        header = generate_apworld_mapping.find_header_row(rows)
        column = next(i for i, cell in enumerate(rows[header]) if cell.startswith("18+"))
        adult = {row[0].strip(): row[column] for row in rows[header + 1:]}
        marks = {entry["game"]: adult.get(entry["game"]) for entry in self.allowlist.values()}
        self.assertEqual({game: mark for game, mark in marks.items() if mark != "FALSE"}, {})

    def test_combined_data_enables_exactly_the_ci_set(self):
        combined = json.loads(COMBINED.read_text(encoding="utf-8"))["apworlds"]
        enabled = {apworld_id for apworld_id, data in combined.items() if data["enabled"]}
        self.assertEqual(enabled, lists.ci_apworld_ids(self.mapping, self.allowlist))

    def test_combine_script_reproduces_the_enabled_set(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "combined.json"
            subprocess.run([sys.executable, "scripts/combine_apworld_data.py", "--allowlist", "--output", str(out)],
                           cwd=ROOT, check=True, capture_output=True)
            fresh = json.loads(out.read_text(encoding="utf-8"))["apworlds"]
        self.assertEqual({i for i, data in fresh.items() if data["enabled"]}, set(self.allowlist))

    def test_every_install_all_in_the_workflows_passes_the_allowlist(self):
        for name in WORKFLOWS:
            text = (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")
            calls = [line for line in text.splitlines() if "install_apworlds.py --install-all" in line]
            self.assertTrue(calls, name)
            for line in calls:
                self.assertIn("--allowlist", line, name)


class TestPinChecks(unittest.TestCase):
    content = b"an apworld"

    def setUp(self):
        self.allowlist = {"demo": {"game": "Demo", "apworld_id": "demo", "basis": "open"}}
        self.pin = {"game": "Demo", "apworld_id": "demo", "host": "github.com", "version": "1",
                    "url": "https://github.com/a/b/-/raw/c/demo.apworld",
                    "sha256": hashlib.sha256(self.content).hexdigest()}

    def refused(self, message, **changes):
        pin = {**copy.deepcopy(self.pin), **changes}
        with self.assertRaisesRegex(lists.ApworldListError, "Demo.*" + message):
            lists.check_pin(pin, self.allowlist)

    def test_good_pin_downloads(self):
        lists.check_pin(self.pin, self.allowlist)
        with tempfile.TemporaryDirectory() as tmp:
            path = lists.download_pin(self.pin, tmp, fetch=lambda url: self.content)
            self.assertEqual(path.name, "demo.apworld")
            self.assertEqual(path.read_bytes(), self.content)

    def test_wrong_bytes_are_refused_by_name_and_not_written(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(lists.ApworldListError, "Demo: sha256 mismatch"):
                lists.download_pin(self.pin, tmp, fetch=lambda url: b"something else")
            self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_missing_fields_are_refused(self):
        for field in ("sha256", "url", "version", "host"):
            with self.subTest(field):
                self.refused(f"has no {field}", **{field: ""})

    def test_short_hash_is_refused(self):
        self.refused("64 lower-case hex", sha256="abc")

    def test_host_outside_the_list_is_refused(self):
        self.refused("not an allowed host", host="example.com", url="https://example.com/demo.apworld")
        self.refused("not an allowed host", url="https://example.com/demo.apworld")
        self.refused("not an allowed host", url="https://github.com@example.com/demo.apworld")

    def test_plain_http_is_refused(self):
        self.refused("not https", url="http://github.com/demo.apworld")

    def test_pin_off_the_allowlist_is_refused(self):
        self.refused("not on the allowlist", apworld_id="other")


class TestInstallPins(unittest.TestCase):
    pin = {"game": "Demo", "version": "1", "host": "github.com"}

    def install(self, error):
        with mock.patch.object(install_apworlds, "download_pin", side_effect=error):
            return install_apworlds.install_pins([self.pin], dry_run=False)

    def test_wrong_bytes_stop_the_run(self):
        self.assertEqual(self.install(lists.ApworldListError("sha256 mismatch")), ([("Demo", "sha256 mismatch")], True))

    def test_a_host_that_is_down_is_reported_without_stopping_the_run(self):
        self.assertEqual(self.install(OSError("timed out")), ([("Demo", "timed out")], False))


class TestUnready(unittest.TestCase):
    def test_the_newest_index_version_decides(self):
        def version(number, unready):
            return SimpleNamespace(version_tuple=(number,), unready=unready)
        packages = {"hidden": {"1": version(1, False), "2": version(2, True)},
                    "cleared": {"1": version(1, True), "2": version(2, False)}, "empty": {}}
        self.assertEqual(lists.unready_ids(packages), {"hidden"})

    def run_install(self, unready):
        """`--install-all --allowlist --dry-run` with one pinned world, against a fake index."""
        versions = {"1": SimpleNamespace(version_tuple=(1,), unready=unready, id="demo", world_version="1")}
        repositories = SimpleNamespace(load_repos_from_settings=lambda: None, refresh=lambda: None,
                                       packages_by_id_version={"demo": versions})
        manager = SimpleNamespace(repositories=repositories, refresh_apworld_table=lambda: [],
                                  SortStages=SimpleNamespace(BUNDLED=-10))
        package = SimpleNamespace(RepoWorld=SimpleNamespace(settings=SimpleNamespace()))
        pin = {"game": "Demo", "apworld_id": "demo", "version": "1", "host": "github.com"}
        modules = {"worlds.apworld_manager": package, "worlds.apworld_manager.world_manager": manager}
        out = io.StringIO()
        with mock.patch.dict(sys.modules, modules), \
                mock.patch.object(sys, "argv", ["install", "--install-all", "--allowlist", "--dry-run"]), \
                mock.patch.object(install_apworlds, "load_allowlist", return_value={"demo": pin}), \
                mock.patch.object(install_apworlds, "load_pins", return_value=[pin]), \
                mock.patch.object(install_apworlds, "load_mapping", return_value={
                    "matched": {"Demo": {"apworld_id": "demo", "status": "Stable"}}}), \
                mock.patch.object(install_apworlds, "save_download_urls"), \
                contextlib.redirect_stdout(out):
            install_apworlds.main()
        return out.getvalue()

    def test_a_pin_never_passes_the_unready_flag(self):
        self.assertIn("[pinned] Demo", self.run_install(unready=False))
        refused = self.run_install(unready=True)
        self.assertNotIn("[pinned] Demo", refused)
        self.assertIn("flagged unready in the index, not installed: Demo", refused)


class TestInstallSelection(unittest.TestCase):
    def select(self, allowlist, include_after_dark=False):
        worlds = [world("listed", after_dark=True), world("other", after_dark=True), world("plain")]
        chosen = install_apworlds.select_install_all(
            worlds, -10, lambda w: True, include_after_dark, False, allowlist)
        return [w["latest_version"].id for w in chosen]

    def test_an_after_dark_world_never_installs_with_the_allowlist(self):
        self.assertEqual(self.select({"listed": {}, "plain": {}}), ["plain"])
        self.assertEqual(self.select({"listed": {}, "plain": {}}, include_after_dark=True), ["plain"])

    def test_without_the_allowlist_after_dark_still_needs_its_flag(self):
        self.assertEqual(self.select(None), ["plain"])
        self.assertEqual(self.select(None, include_after_dark=True), ["listed", "other", "plain"])


class TestSpreadsheetHeader(unittest.TestCase):
    def names(self, csv_text):
        return [game["spreadsheet_name"] for game in generate_apworld_mapping.parse_spreadsheet_csv(csv_text)]

    def test_header_on_the_first_row(self):
        self.assertEqual(self.names('"A note! Game","Another. Stability"\n"First","Stable"\n"Second","Unstable"\n'),
                         ["First", "Second"])

    def test_header_after_note_rows(self):
        self.assertEqual(self.names('"Note","Text"\n"Note","Text"\n"Game","Status"\n"First","Stable"\n'), ["First"])

    def test_no_header_is_refused(self):
        with self.assertRaisesRegex(ValueError, "no header row"):
            self.names('"First","Stable"\n')


if __name__ == "__main__":
    unittest.main()
