"""Universal Tracker: which tracking modes honour a world's TrackerException.

UT v0.3.9 lets a world raise ``TrackerException`` during UT's internal
generation when its options are ones UT's regeneration cannot reproduce. The
base (``TrackerCoreBase``) catches it in two places, launch-time generation
(``run_generator``) and the connect-time slot_data regen (``regen_slots``),
and sets ``tracker_disabled``.

⚖ the maintainer 2026-12-15 ("Mode-aware"): the fork's pickle and worldgen
modes do not regenerate, so they keep tracking; the original modes
(original, original_seeded) honour the exception as upstream does. A world
author's ``disable_ut`` is a different thing and disables every mode.

The exception is raised by the real code paths: a real ``run_generator``
over a one-slot APQuest YAML whose ``generate_early`` raises, and a real
``regen_slots`` over a yamlless world whose ``interpret_slot_data`` raises.
Only the pickle/worldgen LOADERS are stubbed (they report success): what is
under test is the disable decision, not the loaders.
"""
import logging
import os
import tempfile
import unittest
from unittest import mock

import worlds  # noqa: F401  (registers every world, the tracker included)
from worlds.AutoWorld import AutoWorldRegister
from worlds.tracker import DeferredEntranceMode, TrackerException
from worlds.tracker.TrackerCore import TrackerCore
from worlds.tracker.TrackerCoreBase import TrackerLogLineGroup

GAME = "APQuest"  # kept registered under pytest by conftest.py
SLOT = "Player1"


def _raise_tracker_exception(*args, **kwargs):
    raise TrackerException(message="options incompatible with UT (test)")


class YamllessRegenWorld:
    """A connected world class that UT generates without a YAML, whose
    interpret_slot_data raises: the regen_slots entry point."""
    game = GAME
    ut_can_gen_without_yaml = True
    interpret_slot_data = staticmethod(_raise_tracker_exception)


class PlainWorld:
    """A connected world class with no regen hooks."""
    game = GAME


class DisabledWorld:
    game = GAME
    disable_ut = True


class TrackerExceptionModesTest(unittest.TestCase):
    def setUp(self):
        self.core = TrackerCore(logging.getLogger("UTTest"), False, False)
        self.core.use_tracking_mode_config = False
        self.core.set_slot_params(GAME, 1, SLOT, 0)
        # UT's host settings require an existing Players folder (CI has none): give the
        # core its own, with every log-line group sorted, as _set_host_settings would.
        self._players = tempfile.TemporaryDirectory()
        self.addCleanup(self._players.cleanup)
        priorities = {group.value: 0 for group in TrackerLogLineGroup}
        priorities.update({"error": -1, "other": 1, "ut_status": 2})
        host = (self._players.name, "Both", False, False, DeferredEntranceMode.default, False,
                priorities, "location")
        p = mock.patch.object(TrackerCore, "_set_host_settings", return_value=host)
        p.start()
        self.addCleanup(p.stop)
        # what run_generator would have set; tests that skip it still need it
        (_, self.core.output_format, self.core.hide_excluded, self.core.use_split,
         self.core.enforce_deferred_connections, self.core.enable_glitched_logic,
         self.core.sorting_priorities, self.core.sorting_method) = host
        # every mode is tried in this order unless a test says otherwise
        self._config = mock.patch.object(TrackerCore, "_load_tracking_mode_config", return_value=None)
        self._config.start()
        self.addCleanup(self._config.stop)

    # -- helpers ----------------------------------------------------------
    def _launch_with_exception(self):
        """Real launch-time generation; the world raises in generate_early."""
        world_cls = AutoWorldRegister.world_types[GAME]
        with tempfile.TemporaryDirectory() as yaml_dir:
            with open(os.path.join(yaml_dir, "p1.yaml"), "w") as f:
                f.write(f"name: {SLOT}\ngame: {GAME}\n{GAME}: {{}}\n")
            with mock.patch.object(world_cls, "generate_early", _raise_tracker_exception, create=True):
                self.core.run_generator(None, None, yaml_dir)
        self.assertTrue(self.core.tracker_disabled, "precondition: launch-time TrackerException disables UT")
        self.assertIn("test", self.core.gen_error)

    def _stub_pickle(self):
        self.core.pickle_path = "stub.pkl.gz"
        for name in ("load_multiworld_from_pickle", "initialize_tracking_from_pickle"):
            p = mock.patch.object(self.core, name, return_value=True)
            p.start()
            self.addCleanup(p.stop)

    def _stub_worldgen(self):
        self.core.rules_json_path = "stub_rules.json"
        for name in ("generate_and_load_worldgen_world", "initialize_tracking_from_worldgen"):
            p = mock.patch.object(self.core, name, return_value=True)
            p.start()
            self.addCleanup(p.stop)

    def _no_seed(self):
        p = mock.patch.object(self.core, "_resolve_seed_number", return_value=None)
        p.start()
        self.addCleanup(p.stop)

    # -- launch-time exception (run_generator) ----------------------------
    def test_launch_exception_pickle_keeps_tracking(self):
        self._launch_with_exception()
        self._stub_pickle()
        self.core.initalize_tracker_core(PlainWorld, {})
        self.assertFalse(self.core.tracker_disabled)

    def test_launch_exception_worldgen_keeps_tracking(self):
        self._launch_with_exception()
        self._stub_worldgen()
        self.core.initalize_tracker_core(PlainWorld, {})
        self.assertFalse(self.core.tracker_disabled)

    def test_launch_exception_original_is_disabled(self):
        self._launch_with_exception()
        self._no_seed()
        self.core.initalize_tracker_core(PlainWorld, {})
        self.assertTrue(self.core.tracker_disabled)
        self.assertIsNone(self.core.updateTracker().state)

    def test_launch_exception_original_seeded_is_disabled(self):
        self._launch_with_exception()
        with mock.patch.object(self.core, "_resolve_seed_number", return_value=1):
            self.core.initalize_tracker_core(PlainWorld, {})
        self.assertTrue(self.core.tracker_disabled)
        self.assertIsNone(self.core.updateTracker().state)

    # -- connect-time exception (regen_slots) -----------------------------
    def test_regen_exception_original_is_disabled(self):
        self._no_seed()
        self.core.initalize_tracker_core(YamllessRegenWorld, {"x": 1})
        self.assertTrue(self.core.tracker_disabled)
        self.assertIsNone(self.core.updateTracker().state)

    def test_regen_exception_original_seeded_is_disabled(self):
        with mock.patch.object(self.core, "_resolve_seed_number", return_value=1):
            self.core.initalize_tracker_core(YamllessRegenWorld, {"x": 1})
        self.assertTrue(self.core.tracker_disabled)

    def test_regen_exception_then_pickle_keeps_tracking(self):
        # original_seeded is tried first and hits the regen exception; pickle loads next
        self._config.stop()
        self._stub_pickle()
        cfg = {"fallback_order": ["original_seeded", "pickle", "original"], "game_results": {}}
        with mock.patch.object(TrackerCore, "_load_tracking_mode_config", return_value=cfg), \
                mock.patch.object(self.core, "_resolve_seed_number", return_value=1):
            self.core.initalize_tracker_core(YamllessRegenWorld, {"x": 1})
        self._config.start()
        self.assertFalse(self.core.tracker_disabled)
        self.assertTrue(self.core.gen_error, "the regen exception did fire before pickle loaded")

    def test_regen_exception_then_worldgen_keeps_tracking(self):
        self._config.stop()
        self._stub_worldgen()
        cfg = {"fallback_order": ["original_seeded", "worldgen", "original"], "game_results": {}}
        with mock.patch.object(TrackerCore, "_load_tracking_mode_config", return_value=cfg), \
                mock.patch.object(self.core, "_resolve_seed_number", return_value=1):
            self.core.initalize_tracker_core(YamllessRegenWorld, {"x": 1})
        self._config.start()
        self.assertFalse(self.core.tracker_disabled)
        self.assertTrue(self.core.gen_error, "the regen exception did fire before worldgen loaded")

    # -- disable_ut is not a TrackerException: every mode stays off -------
    def test_disable_ut_disables_pickle_and_worldgen(self):
        self._stub_pickle()
        self._stub_worldgen()
        self.core.initalize_tracker_core(DisabledWorld, {})
        self.assertTrue(self.core.tracker_disabled)
        self.assertIsNone(self.core.updateTracker().state)


if __name__ == "__main__":
    unittest.main()
