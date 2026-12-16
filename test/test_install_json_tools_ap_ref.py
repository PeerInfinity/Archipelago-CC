"""scripts/install_json_tools.py --ap-ref: which Archipelago ref the install test clones.

⚖ the maintainer 2026-12-15 ("New flag, default synced"): by default the test clones
the release the JSON Tools source is synced to (its Utils.__version__ → that upstream
tag), refused by name when upstream has no such tag; "latest" = the newest release;
any other value is cloned as given ("main" = the old behaviour). Before, it always
cloned upstream's default branch, so a ROM-less run met a version with no patch set.

No network: the HTTP read, ls-remote and clone commands are stubbed.
"""
import importlib.util
import json
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "install_json_tools", REPO / "scripts" / "install_json_tools.py")
assert _spec is not None and _spec.loader is not None
harness = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(harness)

UTILS_068 = b'import os\n__version__ = "0.6.8"\nversion_tuple = tuplize_version(__version__)\n'


class ResolveApRef(unittest.TestCase):
    def test_parse_ap_version(self):
        self.assertEqual(harness.parse_ap_version(UTILS_068.decode()), "0.6.8")
        self.assertIsNone(harness.parse_ap_version("x = 1\n"))

    def test_synced_reads_the_source_branch_and_checks_the_tag(self):
        urls = []

        def get(url):
            urls.append(url)
            return UTILS_068
        with mock.patch.object(harness, "_http_get", get), \
                mock.patch.object(harness, "upstream_tag_exists", lambda tag: tag == "0.6.8"):
            ref, why = harness.resolve_ap_ref("synced", "dev")
            self.assertEqual(ref, "0.6.8")
            self.assertEqual(urls, ["https://github.com/PeerInfinity/Archipelago-CC/raw/main/Utils.py"])
            harness.resolve_ap_ref("synced", "stable")
            self.assertEqual(urls[-1], "https://github.com/PeerInfinity/Archipelago/raw/JSONExport/Utils.py")

    def test_synced_without_an_upstream_tag_is_refused_by_name(self):
        with mock.patch.object(harness, "_http_get", lambda url: UTILS_068), \
                mock.patch.object(harness, "upstream_tag_exists", lambda tag: False):
            ref, why = harness.resolve_ap_ref("synced", "dev")
        self.assertIsNone(ref)
        self.assertIn("synced to Archipelago 0.6.8", why)
        self.assertIn("has no tag 0.6.8", why)
        self.assertIn("--ap-ref", why)

    def test_latest_reads_the_release_api(self):
        with mock.patch.object(harness, "_http_get",
                               lambda url: json.dumps({"tag_name": "0.6.9"}).encode()):
            self.assertEqual(harness.resolve_ap_ref("latest", "dev")[0], "0.6.9")

    def test_explicit_ref_is_passed_through(self):
        with mock.patch.object(harness, "_http_get", side_effect=AssertionError("no network")):
            self.assertEqual(harness.resolve_ap_ref("main", "dev")[0], "main")

    def test_unreadable_source_is_refused(self):
        def boom(url):
            raise OSError("offline")
        with mock.patch.object(harness, "_http_get", boom):
            ref, why = harness.resolve_ap_ref("synced", "dev")
        self.assertIsNone(ref)
        self.assertIn("offline", why)


class CloneCommand(unittest.TestCase):
    TARGET = Path("/nonexistent/target-x")  # str() of it has backslashes on Windows

    def _clone(self, ref):
        calls = []
        with mock.patch.object(harness, "run_command",
                               lambda cmd, desc, **k: (calls.append(cmd), (True, "", ""))[1]):
            ok = harness.clone_archipelago(self.TARGET, ref)
        self.assertTrue(ok)
        return calls

    def test_tag_or_branch_clones_with_branch(self):
        calls = self._clone("0.6.8")
        self.assertEqual(calls, [["git", "clone", "--branch", "0.6.8",
                                  harness.OFFICIAL_ARCHIPELAGO_REPO, str(self.TARGET)]])

    def test_commit_is_checked_out_after_cloning(self):
        calls = self._clone("54803be064")
        self.assertEqual(calls[0], ["git", "clone", harness.OFFICIAL_ARCHIPELAGO_REPO,
                                    str(self.TARGET)])
        self.assertEqual(calls[1], ["git", "-C", str(self.TARGET), "checkout", "-q",
                                    "54803be064"])


if __name__ == "__main__":
    unittest.main()
