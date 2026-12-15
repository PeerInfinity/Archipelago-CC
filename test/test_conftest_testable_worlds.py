"""The root conftest prunes ``AutoWorldRegister.testable_worlds`` when it exists,
and carries upstream 0.6.8's AP_TEST_WORLDS hooks as no-ops while the variable is unset.

Upstream 0.6.8's ``worlds/__init__.py`` binds ``testable_worlds`` as a COPY of
``world_types`` and ``test/general`` iterates it, so pruning ``world_types`` alone
leaves every excluded world in the run (the 0.6.8 trial merge: 1,838 failures).
On a base without the attribute the prune must do nothing. Both cases are driven
here with a stubbed attribute, so the test runs the same on either base.
"""

from __future__ import annotations

import importlib.util
import os
import pathlib
import types
import unittest
from unittest import mock

from worlds.AutoWorld import AutoWorldRegister

# A string name: the attribute exists only from upstream 0.6.8 on.
_ATTR = "testable_worlds"
_ROOT_CONFTEST = pathlib.Path(__file__).resolve().parent.parent / "conftest.py"


def _load_root_conftest():
    spec = importlib.util.spec_from_file_location("_archipelago_cc_root_conftest", _ROOT_CONFTEST)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _ExcludedWorld:
    __module__ = "worlds.alttp.fake"


class _KeptWorld:
    __module__ = "worlds.not_an_excluded_world.fake"


class _FakeConfig:
    def __init__(self, markexpr: str = "") -> None:
        self.option = types.SimpleNamespace(markexpr=markexpr)
        self.ini_lines: list[tuple[str, str]] = []

    def addinivalue_line(self, name: str, line: str) -> None:
        self.ini_lines.append((name, line))


class _FakeItem:
    def __init__(self, nodeid: str, cls: type | None = None) -> None:
        self.nodeid = nodeid
        self.path = pathlib.Path(nodeid.split("::", 1)[0])
        self.cls = cls
        self.markers: list[str] = []

    def add_marker(self, name: str) -> None:
        self.markers.append(name)


class _WorldRelevant:
    world_relevant = True


class TestConftestTestableWorlds(unittest.TestCase):
    def setUp(self) -> None:
        self.conftest = _load_root_conftest()
        self.had_attr = hasattr(AutoWorldRegister, _ATTR)
        self.saved = getattr(AutoWorldRegister, _ATTR, None)

    def tearDown(self) -> None:
        if self.had_attr:
            setattr(AutoWorldRegister, _ATTR, self.saved)
        elif hasattr(AutoWorldRegister, _ATTR):
            delattr(AutoWorldRegister, _ATTR)

    def test_excluded_world_is_pruned_from_testable_worlds(self) -> None:
        self.assertIn("alttp", self.conftest.UPSTREAM_WORLDS)
        setattr(AutoWorldRegister, _ATTR, {"Excluded": _ExcludedWorld, "Kept": _KeptWorld})
        self.conftest.pytest_configure(_FakeConfig())
        self.assertEqual(sorted(getattr(AutoWorldRegister, _ATTR)), ["Kept"])

    def test_absent_testable_worlds_is_a_no_op(self) -> None:
        if hasattr(AutoWorldRegister, _ATTR):
            delattr(AutoWorldRegister, _ATTR)
        self.conftest.pytest_configure(_FakeConfig())
        self.assertFalse(hasattr(AutoWorldRegister, _ATTR))

    def test_gl_is_an_upstream_world(self) -> None:
        # Upstream 0.6.8 adds worlds/gl; listed ahead of the merge so the add/add is mechanical.
        self.assertIn("gl", self.conftest.UPSTREAM_WORLDS)


class TestConftestApTestWorldsHooks(unittest.TestCase):
    def setUp(self) -> None:
        self.conftest = _load_root_conftest()

    def _env(self, value: str | None):
        env = {k: v for k, v in os.environ.items() if k != "AP_TEST_WORLDS"}
        if value is not None:
            env["AP_TEST_WORLDS"] = value
        return mock.patch.dict(os.environ, env, clear=True)

    def test_markexpr_untouched_without_ap_test_worlds(self) -> None:
        config = _FakeConfig()
        with self._env(None):
            self.conftest.pytest_configure(config)
        self.assertEqual(config.option.markexpr, "")
        self.assertEqual([name for name, _ in config.ini_lines], ["markers"])
        self.assertTrue(config.ini_lines[0][1].startswith("world:"))

    def test_ap_test_worlds_implies_world_marker_unless_m_given(self) -> None:
        implied, explicit = _FakeConfig(), _FakeConfig(markexpr="not world")
        with self._env("seedling"):
            self.conftest.pytest_configure(implied)
            self.conftest.pytest_configure(explicit)
        self.assertEqual(implied.option.markexpr, "world")
        self.assertEqual(explicit.option.markexpr, "not world")

    def test_ignore_collect_is_a_no_op_without_ap_test_worlds(self) -> None:
        with self._env(None):
            self.assertIsNone(self.conftest.pytest_ignore_collect(pathlib.Path("worlds/alttp/test"), None))
        with self._env(" , "):
            self.assertIsNone(self.conftest.pytest_ignore_collect(pathlib.Path("worlds/alttp/test"), None))

    def test_ignore_collect_skips_unnamed_world_dirs(self) -> None:
        with self._env("seedling, metamath"):
            ignore = self.conftest.pytest_ignore_collect
            self.assertTrue(ignore(pathlib.Path("worlds/alttp/test"), None))
            self.assertIsNone(ignore(pathlib.Path("worlds/seedling/test"), None))
            self.assertIsNone(ignore(pathlib.Path("worlds/metamath"), None))
            self.assertIsNone(ignore(pathlib.Path("worlds"), None))
            self.assertIsNone(ignore(pathlib.Path("test/general"), None))

    def test_world_marker_on_world_relevant_classes_and_worlds_tree(self) -> None:
        items = [_FakeItem("test/general/test_ids.py::TestIDs::test_x", _WorldRelevant),
                 _FakeItem("worlds/seedling/test/test_a.py::test_b"),
                 _FakeItem("test/general/test_other.py::TestOther::test_y", object),
                 _FakeItem("test/test_plain.py::test_z")]
        self.conftest.pytest_collection_modifyitems(None, items)
        self.assertEqual([item.markers for item in items], [["world"], ["world"], [], []])
