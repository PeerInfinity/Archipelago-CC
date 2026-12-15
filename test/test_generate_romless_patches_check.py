"""`scripts/build/generate_romless_patches.py --check` names a stale romless snapshot.

A romless snapshot ships whole-file copies of upstream files with the fork's ROM-less
edits. When upstream changes one of those files after the snapshot was cut, applying
the snapshot silently reverts the change (measured 2026-12-14: the 0.6.8 snapshot was
cut from pre-release upstream main, and tag 0.6.8 then changed worlds/tloz/__init__.py).
These rows build a throwaway upstream repository in a temp dir and pin each verdict of
the check, the manifest's recorded base, and the refusal when no base is known.

Nothing here writes to the tree; it needs only git and the standard library.
"""
import hashlib
import importlib.util
import io
import json
import os
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "generate_romless_patches", REPO / "scripts" / "build" / "generate_romless_patches.py")
assert _spec is not None and _spec.loader is not None
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)


def _git(cwd, *args):
    env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
           "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid",
           "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull}
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, env=env,
                          capture_output=True, text=True).stdout.strip()


def _write(root, path, text):
    p = Path(root) / path
    p.parent.mkdir(parents=True, exist_ok=True)
    # LF on every platform: text mode would write CRLF on Windows, and this repository
    # has no autocrlf to undo it, so the blobs would not match _sha(text).
    p.write_text(text, newline="\n")


def _sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


class RomlessSnapshotCheck(unittest.TestCase):
    """Upstream base commit -> tag "9.9.9": tloz changes, smw unchanged, soe removed,
    a new upstream worlds/RomlessUtils.py appears; settings.py is the fork-only file."""

    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        cls.up = Path(cls._tmp.name) / "upstream"
        cls.up.mkdir()
        _git(cls.up, "init", "-q")
        _write(cls.up, "worlds/tloz/__init__.py", "tloz v1\n")
        _write(cls.up, "worlds/smw/__init__.py", "smw v1\n")
        _write(cls.up, "worlds/soe/__init__.py", "soe v1\n")
        _git(cls.up, "add", "-A")
        _git(cls.up, "commit", "-q", "-m", "base")
        cls.base = _git(cls.up, "rev-parse", "HEAD")
        _write(cls.up, "worlds/tloz/__init__.py", "tloz v2 (DialogSpeed)\n")
        _write(cls.up, "worlds/RomlessUtils.py", "now upstream\n")
        _git(cls.up, "rm", "-q", "worlds/soe/__init__.py")
        _git(cls.up, "add", "-A")
        _git(cls.up, "commit", "-q", "-m", "release")
        _git(cls.up, "tag", "9.9.9")
        cls.ref = _git(cls.up, "rev-parse", "HEAD")

    @classmethod
    def tearDownClass(cls):
        cls._tmp.cleanup()

    def _manifest(self, with_base):
        files = {p: {"patched_sha256": "x"} for p in (
            "worlds/tloz/__init__.py", "worlds/smw/__init__.py", "worlds/soe/__init__.py")}
        infra = {p: {"patched_sha256": "x"} for p in ("settings.py", "worlds/RomlessUtils.py")}
        m = {"version": "9.9.9", "files": files, "infrastructure_files": infra}
        if with_base:
            m["base"] = {"ref": "base", "commit": self.base}
        return m

    def _assert_verdicts(self, report):
        self.assertEqual(report["stale"], ["worlds/tloz/__init__.py"])
        self.assertEqual(report["unchanged"], ["worlds/smw/__init__.py"])
        self.assertEqual(report["removed"], ["worlds/soe/__init__.py"])
        self.assertEqual(report["added"], ["worlds/RomlessUtils.py"])
        self.assertEqual(report["fork_only"], ["settings.py"])
        self.assertEqual(report["ref"], self.ref)

    def test_recorded_base_commit(self):
        self._assert_verdicts(gen.check_snapshot(self._manifest(True), self.up, "9.9.9"))

    def test_legacy_manifest_with_base_flag(self):
        report = gen.check_snapshot(self._manifest(False), self.up, "9.9.9", base=self.base)
        self._assert_verdicts(report)
        self.assertEqual(report["base"], self.base)

    def test_recorded_upstream_hashes_need_no_base_objects(self):
        """A generated manifest records each file's upstream sha256 (null = absent
        upstream), so the check reads only the ref's objects."""
        m = self._manifest(False)
        m["base"] = {"ref": "gone", "commit": "0" * 40}  # not in the repository
        m["files"]["worlds/tloz/__init__.py"]["upstream_sha256"] = _sha("tloz v1\n")
        m["files"]["worlds/smw/__init__.py"]["upstream_sha256"] = _sha("smw v1\n")
        m["files"]["worlds/soe/__init__.py"]["upstream_sha256"] = _sha("soe v1\n")
        m["infrastructure_files"]["settings.py"]["upstream_sha256"] = None
        m["infrastructure_files"]["worlds/RomlessUtils.py"]["upstream_sha256"] = None
        self._assert_verdicts(gen.check_snapshot(m, self.up, "9.9.9"))

    def test_generated_manifest_records_its_base(self):
        """What generation writes (--base-ref) is what the check then reads."""
        m = self._manifest(False)
        gen.record_upstream_base(m, self.up, "base", self.base)
        self.assertEqual(m["base"], {"ref": "base", "commit": self.base})
        self.assertEqual(m["files"]["worlds/tloz/__init__.py"]["upstream_sha256"],
                         _sha("tloz v1\n"))
        self.assertIsNone(m["infrastructure_files"]["settings.py"]["upstream_sha256"])
        m["base"]["commit"] = "0" * 40  # the hashes alone must carry the base side
        self._assert_verdicts(gen.check_snapshot(m, self.up, "9.9.9"))

    def test_no_base_refuses_by_name(self):
        with self.assertRaisesRegex(RuntimeError, "--base"):
            gen.check_snapshot(self._manifest(False), self.up, "9.9.9")

    def test_unknown_ref_refuses_by_name(self):
        with self.assertRaisesRegex(RuntimeError, "no-such-tag"):
            gen.check_snapshot(self._manifest(True), self.up, "no-such-tag")

    def test_fresh_snapshot_passes(self):
        """Checked against its own base, nothing is stale."""
        report = gen.check_snapshot(self._manifest(True), self.up, self.base)
        self.assertEqual(report["stale"] + report["removed"] + report["added"], [])

    def test_run_check_exit_codes(self):
        with tempfile.TemporaryDirectory() as root:
            snap = Path(root) / "json_tools_patches" / "9.9.9" / "romless"
            snap.mkdir(parents=True)
            (snap / "manifest.json").write_text(json.dumps(self._manifest(True)))
            out = io.StringIO()
            with redirect_stdout(out):
                self.assertEqual(gen.run_check(Path(root), "9.9.9", self.up, "9.9.9", None), 1)
                self.assertEqual(gen.run_check(Path(root), "9.9.9", self.up, self.base, None), 0)
                self.assertEqual(gen.run_check(Path(root), "8.8.8", self.up, "9.9.9", None), 2)
            self.assertIn("STALE (upstream changed this file): worlds/tloz/__init__.py",
                          out.getvalue())
            self.assertIn("No romless snapshot for AP 8.8.8", out.getvalue())


class GenerateFromCrlfCheckout(unittest.TestCase):
    def test_crlf_checkout_generates_the_lf_snapshot(self):
        """A CRLF working tree (Windows, core.autocrlf=true) must give the files and
        checksums an LF one gives, or the manifest disagrees with the committed blobs."""
        keys = [f"worlds/{w}/__init__.py" for w in gen.ROMLESS_WORLDS]
        infra = gen.ROMLESS_INFRASTRUCTURE_FILES
        lf = {key: f"# {key}\nx = 1\n".encode() for key in [*keys, *infra]}
        lf["settings.py"] = b"binary\0\r\n"  # a NUL byte: shipped untouched
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for key, data in lf.items():
                src = root / key
                src.parent.mkdir(parents=True, exist_ok=True)
                src.write_bytes(data if b"\0" in data else data.replace(b"\n", b"\r\n"))
            with mock.patch.object(gen, "get_repo_root", lambda: root), \
                    mock.patch("sys.argv", ["generate", "--version", "9.9.9"]), \
                    redirect_stdout(io.StringIO()):
                self.assertEqual(gen.main(), 0)
            out = root / "json_tools_patches" / "9.9.9" / "romless"
            raw = (out / "manifest.json").read_bytes()
            self.assertNotIn(b"\r", raw)
            manifest = json.loads(raw)
            for section, names in (("files", keys), ("infrastructure_files", infra)):
                self.assertEqual(list(manifest[section]), list(names))
                for key in names:
                    shipped = out / (key.removeprefix("worlds/") if section == "files" else key)
                    self.assertEqual(shipped.read_bytes(), lf[key], key)
                    self.assertEqual(manifest[section][key]["patched_sha256"],
                                     hashlib.sha256(lf[key]).hexdigest(), key)


if __name__ == "__main__":
    unittest.main()
