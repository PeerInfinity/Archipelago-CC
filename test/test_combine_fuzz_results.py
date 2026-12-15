"""The combine steps of the fuzz and world-generator workflows: both artifact layouts, no results, a missing split.

actions/download-artifact extracts a single matching artifact straight into `artifacts/` and several into
one folder each. A combine step that knew only the second layout dropped every one-split run and stayed green.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "test" / "combine-fuzz-results.py"
WORKFLOWS = ROOT / ".github" / "workflows"


class CombineCase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)

    def write_split(self, name, artifact, n, flat=False, **metadata):
        folder = self.dir / "artifacts" / ("" if flat else f"{artifact}-split-{n}")
        folder.mkdir(parents=True, exist_ok=True)
        data = {"metadata": {"seed_mode": "fixed", **metadata}, "results": {f"Game {n}.yaml": {"split": n}}}
        (folder / f"test-results-{name}-split-{n}.json").write_text(json.dumps(data), encoding="utf-8")


class TestFuzzScript(CombineCase):
    def run_script(self, *args):
        return subprocess.run([sys.executable, str(SCRIPT), *args], cwd=self.dir, capture_output=True, text=True)

    def splits(self, numbers, **kwargs):
        for n in numbers:
            self.write_split("worldgen-fixed", "test-results-bundled-worldgen-ut-fuzz", n,
                             ut_version="worldgen", world_source="bundled", **kwargs)

    def combine(self, expected, kind="ut-fuzz", *args):
        return self.run_script("combine", "--kind", kind, "--expected-splits", str(expected), *args)

    def check(self, expected):
        return self.run_script("check", "--expected-splits", str(expected))

    def output(self, name="test-results-worldgen-fixed-seed.json", kind="ut-fuzz"):
        return json.loads((self.dir / "scripts" / "output" / kind / name).read_text(encoding="utf-8"))

    def test_one_artifact_extracted_flat(self):
        self.splits([1], flat=True)
        self.assertEqual(self.combine(1).returncode, 0)
        self.assertEqual(list(self.output()["results"]), ["Game 1.yaml"])
        self.assertEqual(self.check(1).returncode, 0)

    def test_ten_artifacts_in_folders(self):
        self.splits(range(1, 11))
        self.assertEqual(self.combine(10).returncode, 0)
        combined = self.output()
        self.assertEqual(len(combined["results"]), 10)
        self.assertEqual(combined["metadata"]["combined_from"], 10)
        self.assertEqual(combined["metadata"]["total_templates"], 10)
        self.assertEqual(self.check(10).returncode, 0)

    def test_no_results_fails_before_writing(self):
        for make_folder in (False, True):  # download-artifact with no match may not create the folder
            if make_folder:
                (self.dir / "artifacts").mkdir()
            run = self.combine(10)
            self.assertEqual(run.returncode, 1)
            self.assertIn("::error::No result files found", run.stdout)
            self.assertFalse((self.dir / "scripts").exists())

    def test_nine_of_ten_saves_then_fails_naming_the_split(self):
        self.splits(n for n in range(1, 11) if n != 7)
        self.assertEqual(self.combine(10).returncode, 0)
        self.assertEqual(len(self.output()["results"]), 9)
        run = self.check(10)
        self.assertEqual(run.returncode, 1)
        self.assertIn("split(s) 7 of 10", run.stdout)

    def test_output_names(self):
        self.write_split("fixed", "a", 1, flat=True, world_source="apworlds", ut_version="hybrid")
        self.assertEqual(self.combine(1).returncode, 0)
        self.output("test-results-apworlds-hybrid-fixed-seed.json")
        self.assertEqual(self.combine(1, "spoiler-fuzz", "--world-source", "apworlds").returncode, 0)
        self.output("test-results-apworlds-fixed-seed.json", "spoiler-fuzz")
        self.assertEqual(self.combine(1, "spoiler-fuzz").returncode, 0)
        self.output("test-results-fixed-seed.json", "spoiler-fuzz")


class TestFuzzWorkflows(unittest.TestCase):
    def test_combine_precedes_the_commit_and_check_is_last(self):
        for workflow, job in (("test-ut-fuzz.yml", "combine-ut-fuzz"), ("test-spoiler-fuzz.yml", "combine-spoiler-fuzz")):
            with self.subTest(workflow):
                steps = yaml.safe_load((WORKFLOWS / workflow).read_text(encoding="utf-8"))["jobs"][job]["steps"]
                runs = [step.get("run", "") for step in steps]
                combine = next(i for i, run in enumerate(runs) if "combine-fuzz-results.py combine" in run)
                commit = next(i for i, run in enumerate(runs) if "git commit" in run)
                self.assertLess(combine, commit)
                self.assertIn("combine-fuzz-results.py check", runs[-1])


@unittest.skipUnless(sys.platform.startswith("linux"), "the workflow's bash steps run on ubuntu")
class TestWorldGeneratorWorkflow(CombineCase):
    """Runs the combine job's own shell steps on local folders."""

    def setUp(self):
        super().setUp()
        workflow = yaml.safe_load((WORKFLOWS / "test-world-generator.yml").read_text(encoding="utf-8"))
        self.steps = {step["name"]: step for step in workflow["jobs"]["combine-results"]["steps"]}
        self.names = list(self.steps)
        (self.dir / "scripts" / "test").mkdir(parents=True)
        shutil.copy(ROOT / "scripts" / "test" / "combine-test-results.py", self.dir / "scripts" / "test")

    def step(self, name, **env):
        path = os.pathsep.join([str(Path(sys.executable).parent), os.environ["PATH"]])
        return subprocess.run(["bash", "-e", "-c", self.steps[name]["run"]], cwd=self.dir, capture_output=True,
                              text=True, env={**os.environ, "PATH": path, **env})

    def splits(self, mode, numbers, flat=False):
        for n in numbers:
            self.write_split(mode, f"{mode}-results", n, flat)

    def output(self, mode):
        path = self.dir / "scripts" / "output" / "world-generator" / f"test-results-{mode}.json"
        return json.loads(path.read_text(encoding="utf-8"))["results"]

    def test_order(self):
        order = [self.names.index(name) for name in (
            "Check that there are results", "Combine canonical test results", "Combine random test results",
            "Commit and push results", "Check that every split reported")]
        self.assertEqual(order, sorted(order))
        self.assertEqual(order[-1], len(self.names) - 1)

    def test_one_artifact_extracted_flat(self):
        self.splits("canonical", [1], flat=True)
        self.assertEqual(self.step("Check that there are results").returncode, 0)
        run = self.step("Combine canonical test results")
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        self.assertEqual(list(self.output("canonical")), ["Game 1.yaml"])
        self.assertEqual(self.step("Check that every split reported", MODES="canonical", EXPECTED_SPLITS="1").returncode, 0)

    def test_no_results_fails(self):
        run = self.step("Check that there are results")
        self.assertEqual(run.returncode, 1)
        self.assertIn("::error::No result files found", run.stdout)

    def test_missing_split_saves_then_fails_naming_it(self):
        self.splits("canonical", range(1, 11))
        self.splits("random", (n for n in range(1, 11) if n != 1))  # 10 must not stand in for 1
        for mode in ("canonical", "random"):
            run = self.step(f"Combine {mode} test results")
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        self.assertEqual((len(self.output("canonical")), len(self.output("random"))), (10, 9))
        run = self.step("Check that every split reported", MODES="canonical random", EXPECTED_SPLITS="10")
        self.assertEqual(run.returncode, 1)
        self.assertIn("split(s) random 1 of 10", run.stdout)


if __name__ == "__main__":
    unittest.main()
