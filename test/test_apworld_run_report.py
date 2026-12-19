"""An apworld test run reports every game: names that disagree, kept error text, and the missing-game check."""
import contextlib
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import yaml

from scripts.lib import test_results, test_runner, test_utils

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "test-all-sequential.yml"


def load_script(relative):
    spec = importlib.util.spec_from_file_location(Path(relative).stem.replace("-", "_"), ROOT / relative)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


mapping_script = load_script("scripts/build/build-world-mapping.py")
runner_script = load_script("scripts/test/test-all-templates.py")
check_script = load_script("scripts/test/check-apworld-results.py")


class TempDirTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)

    def quiet(self, function, *args, **kwargs):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            result = function(*args, **kwargs)
        self.printed = out.getvalue()
        return result


class TestNamesThatDisagree(TempDirTest):
    def apworld(self, stem, manifest_game, class_game):
        path = self.dir / f"{stem}.apworld"
        with zipfile.ZipFile(path, "w") as zf:
            zf.writestr(f"{stem}/__init__.py", f"class W(World):\n    game = {class_game!r}\n")
            zf.writestr(f"{stem}/archipelago.json", json.dumps({"game": manifest_game}))

    def mapping(self, templates):
        found = self.quiet(mapping_script.build_apworld_mapping, str(self.dir))
        return self.quiet(mapping_script.use_class_names_for_templates, found, templates)

    def test_names_that_agree_keep_their_key(self):
        self.apworld("same", "Same Game", "Same Game")
        self.assertEqual(list(self.mapping({"Same Game": "Same Game.yaml"})), ["Same Game"])

    def test_the_class_name_is_used_when_only_it_has_a_template(self):
        self.apworld("differ", "Long Name", "Short")
        mapping = self.mapping({"Short": "Short.yaml"})
        self.assertEqual(list(mapping), ["Short"])
        self.assertEqual(mapping["Short"]["world_directory"], "differ")

    def test_the_manifest_name_stays_when_it_has_a_template_or_neither_has(self):
        self.apworld("differ", "Long Name", "Short")
        both = {"Long Name": "Long Name.yaml", "Short": "Short.yaml"}
        for templates in (both, {}):
            self.assertEqual(list(self.mapping(templates)), ["Long Name"])

    def test_the_written_mapping_has_the_class_name_and_its_template(self):
        self.apworld("differ", "Long Name", "Short")
        found = self.quiet(mapping_script.build_apworld_mapping, str(self.dir))
        output = self.dir / "mapping.json"
        with mock.patch.object(mapping_script, "build_apworld_mapping", return_value=found), \
                mock.patch.object(mapping_script, "build_template_file_mapping", return_value={"Short": "Short.yaml"}), \
                mock.patch.object(sys, "argv", ["build-world-mapping.py", "--apworlds-only", "-o", str(output)]):
            self.assertEqual(self.quiet(mapping_script.main), 0)
        written = json.loads(output.read_text(encoding="utf-8"))
        self.assertEqual({game: entry["template_file"] for game, entry in written.items()}, {"Short": "Short.yaml"})


class TestWorldSourceFilter(TempDirTest):
    def test_the_game_is_read_from_inside_the_template(self):
        # A template's file name loses the colon that its game has
        for file_name, game in (("Sub Title.yaml", "Sub: Title"), ("Plain.yaml", "Plain"), ("Built In.yaml", "Built In")):
            (self.dir / file_name).write_text(yaml.safe_dump({"game": game}), encoding="utf-8")
        mapping = {"Sub: Title": {"apworld_path": "custom_worlds/sub.apworld"},
                   "Plain": {"apworld_path": "custom_worlds/plain.apworld"}, "Built In": {}}
        files = ["Built In.yaml", "Plain.yaml", "Sub Title.yaml"]
        self.assertEqual(runner_script.select_by_world_source(files, str(self.dir), mapping, True),
                         ["Plain.yaml", "Sub Title.yaml"])
        self.assertEqual(runner_script.select_by_world_source(files, str(self.dir), mapping, False), ["Built In.yaml"])


class TestFailureText(unittest.TestCase):
    def test_starts_at_the_first_failed_row_without_the_checkout_path(self):
        text = test_utils.failure_text("Summary\n[PASS] a\n  [FAIL] b\n at /checkout/frontend/x.js", "output", "/checkout")
        self.assertEqual(text, "[FAIL] b\n at frontend/x.js")

    def test_is_bounded_and_keeps_the_end_of_a_command_that_has_no_failed_row(self):
        for analysis, output, kept in (("[FAIL] first\n" + "x" * 500, "", "[FAIL] first"),
                                       ("Failed: 1", "x" * 500 + "last", "last")):
            text = test_utils.failure_text(analysis, output, "/checkout", limit=100)
            self.assertLessEqual(len(text), 100)
            self.assertIn(kept, text)
            self.assertIn("truncated", text)


class TestLocalPaths(TempDirTest):
    def test_a_real_traceback_loses_the_home_and_checkout_paths(self):
        home, checkout = self.dir / "me", self.dir / "me" / "checkout"
        (home / "venv").mkdir(parents=True)
        checkout.mkdir()
        (home / "venv" / "outside.py").write_text("def fail():\n    raise KeyError('x')\n", encoding="utf-8")
        (checkout / "main.py").write_text("import outside\noutside.fail()\n", encoding="utf-8")
        env = {**os.environ, "PYTHONPATH": str(home / "venv"), "HOME": str(home), "USERPROFILE": str(home)}
        run = subprocess.run([sys.executable, str(checkout / "main.py")], capture_output=True, text=True, env=env)
        self.assertIn(str(home), run.stderr)
        with mock.patch.dict(os.environ, env):
            text = test_utils.failure_text("", run.stderr, str(checkout))
        self.assertNotIn(str(home), text)
        self.assertIn('"main.py"', text)
        self.assertIn(os.path.join("~", "venv", "outside.py"), text)
        self.assertIn("KeyError: 'x'", text)

    def test_the_checkout_path_is_removed_with_either_separator(self):
        for root, sep in (("/work/checkout", "/"), ("C:\\work\\checkout", "\\"), ("C:\\work\\checkout\\", "\\")):
            inside = f"{root.rstrip(sep)}{sep}scripts{sep}main.py"
            text = test_utils.failure_text("", f'File "{inside}", line 1', root)
            self.assertEqual(text, f'File "scripts{sep}main.py", line 1')

    def test_another_users_home_is_replaced_too(self):
        # Joined here so that this file holds no home path itself
        for start, sep in (("/home", "/"), ("/Users", "/"), ("/mnt/c/Users", "/"), ("C:\\Users", "\\")):
            text = test_utils.failure_text("", f'File "{start}{sep}someone{sep}lib.py", line 1', "/checkout")
            self.assertEqual(text, f'File "~{sep}lib.py", line 1')

    def test_a_path_that_is_no_home_stays(self):
        for path in ("/usr/lib/python3/x.py", "docs/home/page.md"):
            self.assertEqual(test_utils.failure_text("", path, "/checkout"), path)

    def test_saving_cleans_every_error_field_and_nothing_else(self):
        home = str(Path.home())
        row = {"error": f"no {home}/a", "first_warning_line": f"{ROOT}/b", "note": f"{home}/c",
               "multiworld_test": {"player_results": [{"first_error_line": f"{home}/d"}]}}
        self.quiet(test_results.save_results, {"metadata": {}, "results": {"Game.yaml": row}}, str(self.dir / "r.json"))
        saved = json.loads((self.dir / "r.json").read_text(encoding="utf-8"))["results"]["Game.yaml"]
        self.assertEqual(saved, {"error": "no ~/a", "first_warning_line": "b", "note": f"{home}/c",
                                 "multiworld_test": {"player_results": [{"first_error_line": "~/d"}]}})


class TestSpoilerVerdict(TempDirTest):
    """One game through the runner with its commands replaced. The previous game left a report that says PASS."""

    REPORT, ANALYSIS = test_utils.SPOILER_REPORT_FILES

    def setUp(self):
        super().setUp()
        self.seed_id = test_runner.compute_seed_id(1)
        for game in ("gamedir", "multiworld"):
            preset = self.dir / "frontend" / "presets" / game / self.seed_id
            preset.mkdir(parents=True)
            (preset / f"{self.seed_id}_rules.json").write_text("{}", encoding="utf-8")
        (self.dir / "Game.yaml").write_text("game: Game\n", encoding="utf-8")
        (self.dir / self.REPORT).write_text("{}", encoding="utf-8")
        (self.dir / self.ANALYSIS).write_text("[PASS] the previous game\n", encoding="utf-8")

    def commands(self, writes, generates=False):
        """run_command's stand-in: the test and the analysis write only the files in `writes`."""
        def run_command(cmd, **_):
            name = self.ANALYSIS if "test:analyze" in cmd else self.REPORT
            if name in writes:
                (self.dir / name).write_text(writes[name], encoding="utf-8")
            return (0 if generates and "Generate.py" in cmd else 1, "npm said no", "")
        return mock.patch.object(test_runner, "run_command", run_command)

    def single(self, writes):
        with self.commands(writes):
            row = self.quiet(test_runner.test_template_single_seed, "Game.yaml", str(self.dir), str(self.dir),
                             {"Game": {"world_directory": "gamedir"}}, "1", test_only=True)
        return row["spoiler_test"]

    def multiworld(self, writes):
        multiworld_dir = self.dir / "Multiworld"
        multiworld_dir.mkdir()
        (multiworld_dir / "Game.yaml").touch()
        (multiworld_dir / "Other.yaml").touch()
        with self.commands(writes):
            row = self.quiet(test_runner.test_template_multiworld, "Game.yaml", str(self.dir), str(self.dir), {}, "1",
                             str(multiworld_dir), {}, 1, test_only=True, keep_templates=True, require_prerequisites=False)
        return row["multiworld_test"]["player_results"]["player_1"]

    def bisect(self, writes=None, command=None):
        multiworld_dir = self.dir / "Multiworld"
        multiworld_dir.mkdir(exist_ok=True)
        (self.dir / "Other.yaml").write_text("game: Other\n", encoding="utf-8")
        with mock.patch.object(test_runner, "run_command", command) if command else self.commands(writes, generates=True):
            result = self.quiet(test_runner.test_template_multiworld_bisect, "Game.yaml", str(self.dir), str(self.dir),
                                {}, "1", str(multiworld_dir), ["Other.yaml"])
        return result["tested_pairs"][0]

    def bisect_player(self, writes):
        return self.bisect(writes)["player_results"]["player_1"]

    def test_either_file_missing_is_a_failure_with_its_reason(self):
        passing = {self.REPORT: "{}", self.ANALYSIS: "[PASS] this game\n"}
        for missing in (self.REPORT, self.ANALYSIS):
            writes = {name: text for name, text in passing.items() if name != missing}
            with self.subTest(missing=missing):
                row = self.single(writes)
                self.assertEqual(row["pass_fail"], "failed")
                self.assertIn(f"no {missing}", row["error_text"])
                self.assertIn("npm said no", row["error_text"])

    def test_both_files_missing_is_a_failure_in_a_multiworld_too(self):
        for run in (self.single, self.multiworld, self.bisect_player):
            with self.subTest(run=run.__name__):
                (self.dir / self.REPORT).write_text("{}", encoding="utf-8")
                (self.dir / self.ANALYSIS).write_text("[PASS] the previous game\n", encoding="utf-8")
                row = run({})
                self.assertEqual(row["pass_fail"], "failed")
                self.assertIn(self.REPORT, row["error_text"])

    def test_a_failing_game_keeps_its_error_text(self):
        row = self.single({self.REPORT: "{}", self.ANALYSIS: "Summary\n[FAIL] sphere 0.1 mismatch\n"})
        self.assertEqual((row["pass_fail"], row["error_text"]), ("failed", "[FAIL] sphere 0.1 mismatch"))

    def test_a_passing_game_has_no_error_text(self):
        row = self.single({self.REPORT: "{}", self.ANALYSIS: "[PASS] this game\n"})
        self.assertEqual(row["pass_fail"], "passed")
        self.assertNotIn("error_text", row)

    def test_the_text_with_its_reason_stays_within_the_limit(self):
        row = test_utils.read_spoiler_result(str(self.dir / "none"), "x" * 3 * test_utils.MAX_ERROR_TEXT)
        self.assertLessEqual(len(row["error_text"]), test_utils.MAX_ERROR_TEXT)

    def test_a_game_that_does_not_generate_keeps_the_end_of_its_output(self):
        with mock.patch.object(test_runner, "run_command", return_value=(1, "", "Traceback\nKeyError: 'x'")):
            row = self.quiet(test_runner.test_template_single_seed, "Game.yaml", str(self.dir), str(self.dir),
                             {"Game": {"world_directory": "gamedir"}}, "1")
        self.assertEqual(row["generation"]["error_text"], "Traceback\nKeyError: 'x'")

    def test_a_multiworld_that_does_not_generate_keeps_the_end_of_its_output(self):
        multiworld_dir = self.dir / "Multiworld"
        multiworld_dir.mkdir()
        (multiworld_dir / "Other.yaml").touch()
        with mock.patch.object(test_runner, "run_command", return_value=(1, "", "KeyError: 'x'")):
            row = self.quiet(test_runner.test_template_multiworld, "Game.yaml", str(self.dir), str(self.dir), {}, "1",
                             str(multiworld_dir), {}, 1, require_prerequisites=False)
        pair = self.bisect(command=lambda *_, **__: (1, "", "KeyError: 'x'"))
        for found in (row, pair):
            self.assertEqual(found["generation"]["error_text"], "KeyError: 'x'")

    def test_a_game_without_a_rules_file_says_so(self):
        for rules in self.dir.glob("frontend/presets/gamedir/*/*_rules.json"):
            rules.unlink()
        self.assertIn("Rules file not found: ", self.single({})["error_text"])


class TestMissingGameCheck(TempDirTest):
    def setUp(self):
        super().setUp()
        self.allowlist = check_script.lists.load_allowlist()
        pins = check_script.lists.load_pins(self.allowlist)
        stems = {pin["apworld_id"]: Path(pin["url"]).stem for pin in pins}
        self.files = {apworld_id: f"{stems.get(apworld_id, apworld_id)}.apworld" for apworld_id in self.allowlist}
        self.worlds = self.dir / "custom-worlds"
        self.worlds.mkdir()
        for name in self.files.values():
            (self.worlds / name).touch()

    def row(self, name):
        return {"world_info": {"apworld_path": f"custom_worlds/{name}"}}

    def check(self, rows, mapping=None, excluded=(), flags=()):
        (self.dir / "results.json").write_text(json.dumps({"results": rows}), encoding="utf-8")
        (self.dir / "mapping.json").write_text(json.dumps(mapping or {}), encoding="utf-8")
        with mock.patch.object(check_script, "load_template_exclude_list", return_value=list(excluded)):
            return self.quiet(check_script.main, [
                "--custom-worlds", str(self.worlds), "--results", str(self.dir / "results.json"),
                "--mapping", str(self.dir / "mapping.json"), *flags])

    def all_rows(self):
        return {f"{apworld_id}.yaml": self.row(name) for apworld_id, name in self.files.items()}

    def test_every_game_with_a_row_passes_also_when_its_test_failed(self):
        rows = self.all_rows()
        rows["fnafw.yaml"]["spoiler_test"] = {"pass_fail": "failed"}
        self.assertEqual(self.check(rows), 0)

    def test_an_installed_game_without_a_row_fails_by_name(self):
        rows = self.all_rows()
        del rows["fnafw.yaml"]
        self.assertEqual(self.check(rows), 1)
        self.assertIn("No result: FNAF World (fnafw.apworld)", self.printed)

    def test_an_allowlisted_game_that_was_not_installed_fails_by_name(self):
        (self.worlds / "iji.apworld").unlink()
        self.assertEqual(self.check(self.all_rows()), 1)
        self.assertIn("Not installed: Iji (iji.apworld)", self.printed)
        self.assertNotIn("No result", self.printed)

    def test_an_excluded_game_is_named_with_its_reason_and_does_not_fail(self):
        rows = self.all_rows()
        del rows["iji.yaml"]
        mapping = {"Iji": {"apworld_path": "custom_worlds/iji.apworld", "template_file": "Iji.yaml"}}
        self.assertEqual(self.check(rows, mapping, [{"name": "Iji.yaml", "reason": "Because."}]), 0)
        self.assertIn("Excluded: Iji (iji.apworld): Because.", self.printed)

    def test_allowlisted_games_on_the_real_exclude_list_do_not_fail(self):
        reasons = {item["name"]: item["reason"]
                   for item in check_script.load_template_exclude_list(include_reasons=True, test_type="main")}
        games = {key: entry["game"] for key, entry in self.allowlist.items() if f"{entry['game']}.yaml" in reasons}
        self.assertTrue(games, "no allowlisted game is on the exclude list: this test checks nothing")
        rows = {f"{key}.yaml": self.row(name) for key, name in self.files.items() if key not in games}
        mapping = {game: {"apworld_path": f"custom_worlds/{self.files[key]}", "template_file": f"{game}.yaml"}
                   for key, game in games.items()}
        excluded = [{"name": name, "reason": reason} for name, reason in reasons.items()]
        self.assertEqual(self.check(rows, mapping, excluded), 0)
        for key, game in games.items():
            self.assertIn(f"Excluded: {game} ({self.files[key]}): {reasons[f'{game}.yaml']}", self.printed)
        # With the test-specific exclusions ignored these games are run, so a missing row counts again
        permanent = check_script.load_template_exclude_list(include_reasons=True, test_type="permanent")
        self.assertEqual(self.check(rows, mapping, permanent, ["--ignore-exclude-list"]), 1)

    def test_a_row_with_only_an_error_counts_by_its_template_name(self):
        rows = self.all_rows()
        del rows["iji.yaml"]
        rows["Iji.yaml"] = {"error": "boom"}
        mapping = {"Iji": {"apworld_path": "custom_worlds/iji.apworld", "template_file": "Iji.yaml"}}
        self.assertEqual(self.check(rows, mapping), 0)
        self.assertIn("Error only, no test ran: Iji.yaml: boom", self.printed)

    def test_no_installed_files_fails(self):
        for name in self.files.values():
            (self.worlds / name).unlink()
        self.assertEqual(self.check(self.all_rows()), 1)
        self.worlds.rmdir()
        self.assertEqual(self.check(self.all_rows()), 1)

    def test_a_run_that_started_from_old_results_says_so(self):
        for flags, warned in (((), False), (("--kept-old-results",), True)):
            self.assertEqual(self.check(self.all_rows(), flags=flags), 0)
            self.assertEqual("::warning::" in self.printed, warned)

    def test_a_missing_results_file_fails(self):
        self.assertEqual(self.quiet(check_script.main, [
            "--custom-worlds", str(self.worlds), "--results", str(self.dir / "none.json")]), 1)


class TestWorkflow(unittest.TestCase):
    def setUp(self):
        self.jobs = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]

    def test_every_combine_job_ends_with_the_check_for_apworld_runs_only(self):
        combine = {name: job["steps"] for name, job in self.jobs.items() if name.startswith("combine-")}
        self.assertTrue(combine)
        for name, steps in combine.items():
            with self.subTest(job=name):
                self.assertIn("check-apworld-results.py", steps[-1]["run"])
                self.assertIn("inputs.template_type == 'apworld'", steps[-1]["if"])
                push = next(step for step in steps if step["name"] == "Commit and push results")
                self.assertIn("git push", push["run"])
                # The check reads the file that the job has just pushed
                checked = re.search(r"--results scripts/output/(\S+)/test-results\.json", steps[-1]["run"])
                assert checked is not None
                self.assertIn(f"'{checked[1]}'", push["env"]["OUTPUT_DIR"])


if __name__ == "__main__":
    unittest.main()
