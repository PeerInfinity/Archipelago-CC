"""Pytest configuration for the Archipelago-CC fork.

This fork carries every upstream Archipelago world plus a large set of
fork-specific worlds (typically *_worldgen variants, plus a handful of
custom worlds like apcalc, seedling, metamath, etc.). Failures in upstream
worlds are not the maintainer's responsibility to fix, and they cause CI
to report misleading red checks on every push.

To keep CI signal focused on this fork's own code, this conftest:

1. Skips collection of ``worlds/<upstream>/test`` directories so per-world
   test suites for upstream worlds do not run.
2. Removes upstream worlds from ``AutoWorldRegister.world_types`` at the
   start of the pytest session so the iteration-over-all-worlds tests in
   ``test/general/`` (e.g. ``test_create_duplicate_locations``,
   ``test_locations_in_datapackage``) do not try to instantiate them.
   Upstream 0.6.8 has those tests iterate ``AutoWorldRegister.testable_worlds``
   instead, a COPY of ``world_types`` (scoped by ``AP_TEST_WORLDS``), so that
   dict is pruned too when it exists. On a base without it this is a no-op.
3. Drops the same worlds from ``worlds.failed_world_loads``, so an excluded
   world whose import failed for an environmental reason (e.g. zillion's
   ``git+`` requirement when pip's clone of GitHub times out on a runner)
   does not red ``test_no_failed_world_loads``. A fork world that fails to
   load still reds it.
4. Carries upstream 0.6.8's own root-conftest hooks (``AP_TEST_WORLDS``
   scoping), so the 0.6.8 merge's add/add conflict on this file resolves to
   ours: ``AP_TEST_WORLDS=<dir>,<dir>`` implies ``-m world`` and skips
   collecting other ``worlds/<dir>`` trees, and the ``world`` marker goes on
   classes with ``world_relevant = True`` and on everything under ``worlds/``.
   With ``AP_TEST_WORLDS`` unset (CI) the marker is the only effect, and it
   selects nothing unless ``-m`` asks for it. On bases before 0.6.8 the
   variable only scopes collection: the general tests' world scoping lives
   in 0.6.8's ``worlds/__init__.py``.

To re-include an upstream world (e.g. while investigating a real
regression), remove it from ``UPSTREAM_WORLDS`` below.

The list was generated from ``git ls-tree -d --name-only upstream/main worlds/``
(remote: https://github.com/ArchipelagoMW/Archipelago.git). Refresh it when
syncing with upstream if new worlds are added there.

The same exclusion is applied to ``WIP_WORLDS`` — fork worlds that ARE ours
but are still under active development and not yet stable enough for the
iterate-over-all-worlds tests. Remove a name from that set once its world is
stable.

``KNOWN_FLAKY_WORLDS`` holds fork worlds that are deliberately parked with
known seed-dependent generation flakiness (e.g. roving FillError /
"Failed to generate chain for sphere N" RuntimeErrors in test_implemented,
test_multiworlds and test_item_links). Unlike WIP_WORLDS these are NOT
expected to stabilize under their own development: either they are prototypes
nobody is developing further (user ruling 2026-07-17), or the flake is in
core fill rather than in the world. Re-include one only if the cause is fixed.

⚠ This set is what the pytest session honours, and it is the ONLY list that
affects CI. ``scripts/data/template-exclude-list.json`` decides which games
``scripts/test/test-world-generator.py`` regenerates a ``_worldgen`` world
FOR; it does not stop pytest collecting a ``_worldgen`` directory that is
already committed. Excluding a game from CI means adding it HERE.
"""

from __future__ import annotations

import logging
import os
import sys

import pytest

# Suppress Settings.autosave during pytest. settings.py registers an atexit
# hook that would write host.yaml back to disk on process exit; under pytest
# that fires an assertion ("Auto-saving ... during unittests") that surfaces
# as noisy "Exception ignored in atexit callback" output, and without -O
# could actually clobber host.yaml with in-memory test state. Setting this
# flag before any Settings instance is constructed both skips the atexit
# registration and turns autosave() into a no-op.
import settings as _settings  # noqa: E402 — imported for side-effect-free flag set
_settings.skip_autosave = True
del _settings

# NOTE: 'generic' and 'apquest' are upstream worlds, but core tests in
# test/general/ look them up by game name as required fixtures
# (world_types["Archipelago"] in test_items.py::test_items_in_datapackage,
# world_types["APQuest"] in test_options.py::test_item_links_name_groups).
# Keep them registered so those tests can find them.
UPSTREAM_WORLDS: frozenset[str] = frozenset({
    "adventure", "ahit", "alttp", "aquaria", "blasphemous",
    "bomb_rush_cyberfunk", "bumpstik", "cccharles", "celeste64",
    "celeste_open_world", "checksfinder", "civ_6", "cv64", "cvcotm",
    "dark_souls_3", "dlcquest", "doom_1993", "doom_ii", "earthbound",
    "factorio", "faxanadu", "ff1", "ffmq", "gl", "heretic", "hk",
    "hylics2", "inscryption", "jakanddaxter", "kdl3", "kh1", "kh2", "ladx",
    "landstalker", "lingo", "lufia2ac", "marioland2", "meritous", "messenger",
    "mlss", "mm2", "mm3", "mmbn3", "musedash", "noita", "oot", "osrs",
    "overcooked2", "paint", "pokemon_emerald", "pokemon_rb", "raft", "ror2",
    "sa2b", "satisfactory", "saving_princess", "sc2", "shapez", "shivers",
    "shorthike", "sm", "sm64ex", "smw", "smz3", "soe", "stardew_valley",
    "subnautica", "terraria", "timespinner", "tloz", "tunic", "tww",
    "undertale", "v6", "wargroove", "witness", "yachtdice", "yoshisisland",
    "yugioh06", "zillion",
})

# Fork worlds that are OURS but still work-in-progress: excluded from the
# iterate-over-all-worlds tests until they stabilize.
#
# (runner_worldgen / runner_sphere_worldgen were listed here until the runner
# substrate was deleted, Cloudberry P4b 2026-11-02.)
WIP_WORLDS: frozenset[str] = frozenset({
    # Hero Core (Minish-Link v1.0.4 apworld, imported 2026-10-06) — roving
    # seed-dependent FillError ("No more spots to place N items") in
    # test_ids / test_implemented; not expected to pass consistently yet
    # (user, 2026-10-07).
    "herocore",
})

# Known-flaky, deliberately parked (see module docstring) — not WIP, not
# expected to stabilize.
KNOWN_FLAKY_WORLDS: frozenset[str] = frozenset({
    # APCalc ("apcalc") was here (2026-07-17): seed-dependent "Failed to
    # generate chain for sphere N" in generate_early. Removed 2026-10-31
    # (sdc-apcalc-rename) after a 500-seed + 300-config sweep found no
    # recurrence; apcalc_worldgen was deleted (user ruling 2026-10-31).
    # It did recur (unittests 41539495088; about 1 seed in 2,500 at the
    # defaults); fixed 2026-11-04 (sdc-apcalc-parity) by a whole-generation
    # retry, pinned in worlds/apcalc/test/test_generator_retry.py.
})

# Everything dropped from AutoWorldRegister for the pytest session:
# upstream (not our responsibility) + our own not-yet-ready worlds +
# parked known-flaky prototypes.
EXCLUDED_WORLDS: frozenset[str] = UPSTREAM_WORLDS | WIP_WORLDS | KNOWN_FLAKY_WORLDS

collect_ignore_glob = [
    pattern
    for name in EXCLUDED_WORLDS
    # Most upstream worlds put their tests under worlds/<name>/test/; a few
    # (e.g. factorio) keep test_*.py at the world-package root.
    for pattern in (f"worlds/{name}/test", f"worlds/{name}/test_*.py")
]


@pytest.fixture(autouse=True)
def _restore_process_logging_and_streams():
    """Undo what a test does to process-wide logging and ``sys`` streams.

    An import with side effects outlives the test that made it, for the rest of
    the xdist worker. Measured: kivy (default ``KIVY_LOG_MODE=KIVY``) set the root
    logger to NOTSET, after which pytest's LogCaptureHandler kept upstream
    ``BaseClasses`` ``logging.debug('Placed %s at %s', item, location)`` records
    alive past tearDown, holding the MultiWorld and failing ``WorldTestBase``'s
    leak check in whatever world ran a fill next on that worker.

    Restores the root level, the ``logging.disable`` level, ``sys.stdout`` /
    ``sys.stderr``, and drops root handlers the test added. pytest's own
    handlers (``_pytest.logging``) are left to pytest, which swaps them per phase.
    """
    root = logging.getLogger()
    level, disabled = root.level, root.manager.disable
    handlers = list(root.handlers)
    stdout, stderr = sys.stdout, sys.stderr
    yield
    root.setLevel(level)
    logging.disable(disabled)
    for handler in root.handlers[:]:
        if handler not in handlers and type(handler).__module__ != "_pytest.logging":
            root.removeHandler(handler)
    sys.stdout, sys.stderr = stdout, stderr


def _is_excluded_world_module(module: str) -> bool:
    parts = module.split(".", 2)
    return len(parts) >= 2 and parts[0] == "worlds" and parts[1] in EXCLUDED_WORLDS


def _ap_test_worlds() -> set[str]:
    env = os.environ.get("AP_TEST_WORLDS", "")
    return {name.strip() for name in env.split(",") if name.strip()}


def pytest_configure(config) -> None:
    # Upstream 0.6.8's conftest: register the marker (0.6.8's pytest.ini also does; a repeat is harmless),
    # and AP_TEST_WORLDS implies `-m world` unless an explicit -m was given.
    config.addinivalue_line(
        "markers", "world: general tests that iterate over every registered world (scope with AP_TEST_WORLDS)")
    if _ap_test_worlds() and not config.option.markexpr:
        config.option.markexpr = "world"

    from worlds import failed_world_loads
    from worlds.AutoWorld import AutoWorldRegister
    from worlds.Files import AutoPatchExtensionRegister, AutoPatchRegister

    # A folder world's failed load is keyed by its directory name, the same
    # names EXCLUDED_WORLDS holds.
    for name in EXCLUDED_WORLDS:
        failed_world_loads.pop(name, None)

    for game, world_type in list(AutoWorldRegister.world_types.items()):
        if _is_excluded_world_module(world_type.__module__):
            AutoWorldRegister.world_types.pop(game, None)

    # Upstream 0.6.8: worlds/__init__.py binds testable_worlds = dict(world_types) (scoped by
    # AP_TEST_WORLDS) and test/general iterates it, so a copy made before this hook still holds
    # every excluded world. Absent on older bases, where this loop does nothing.
    testable_worlds = getattr(AutoWorldRegister, "testable_worlds", None)
    if testable_worlds is not None:
        for game, world_type in list(testable_worlds.items()):
            if _is_excluded_world_module(world_type.__module__):
                testable_worlds.pop(game, None)

    for game, patch_type in list(AutoPatchRegister.patch_types.items()):
        if _is_excluded_world_module(patch_type.__module__):
            AutoPatchRegister.patch_types.pop(game, None)
            ending = getattr(patch_type, "patch_file_ending", None)
            if ending is not None:
                AutoPatchRegister.file_endings.pop(ending, None)

    for game, ext_type in list(AutoPatchExtensionRegister.extension_types.items()):
        if _is_excluded_world_module(ext_type.__module__):
            AutoPatchExtensionRegister.extension_types.pop(game, None)


def pytest_ignore_collect(collection_path, config):  # noqa: ARG001 — pytest hook signature
    """Upstream 0.6.8: with AP_TEST_WORLDS set, skip ``worlds/<dir>/...`` for every dir not named."""
    del config
    selected = _ap_test_worlds()
    if not selected:
        return None
    parts = collection_path.parts
    if "worlds" in parts:
        i = parts.index("worlds")
        if i + 1 < len(parts) and parts[i + 1] not in selected:
            return True
    return None


def _mark_world_items(items) -> None:
    """Upstream 0.6.8: the ``world`` marker on ``world_relevant`` classes and on everything under ``worlds/``."""
    for item in items:
        if getattr(getattr(item, "cls", None), "world_relevant", False) or \
                item.nodeid.split("/", 1)[0] == "worlds":
            item.add_marker("world")


def _is_webhost_test(item) -> bool:
    parts = item.path.parts
    return len(parts) >= 2 and parts[-2] == "webhost" and "test" in parts


def _copy_static_docs_once_per_run(real_copy):
    """Run ``copy_tutorials_files_to_static`` once per xdist run, not per worker.

    ``test/webhost/test_docs.py`` and ``test_sitemap.py`` each call it, and it
    ``rmtree()``s and rebuilds ``WebHostLib/static/generated/docs``. On two
    workers one deletes the files the other is reading (measured at ``-n 5``:
    ``test_sitemap_links`` FileNotFoundError on
    ``.../generated/docs/<game>/setup_en.md``, 4 runs in 10). The first worker
    to arrive builds the directory; the others wait for it and reuse it. The
    handshake is two empty files per run in the temp dir, named for xdist's
    run id.

    ⛔ Not ``xdist_group`` + ``--dist loadgroup``: that mode is ``loadscope``
    plus groups, so it moves whole modules between workers, and measured on
    CI it made ``worlds/seedling``'s MultiWorld leak check fail on every
    ubuntu job (never seen in 40 ``load`` runs). The fix stays out of the
    scheduling.
    """
    import os
    import tempfile
    import time

    run_id = os.environ.get("PYTEST_XDIST_TESTRUNUID")
    if run_id is None:  # one process: nothing to race with
        return real_copy
    base = os.path.join(tempfile.gettempdir(), f"archipelago-cc-static-docs-{run_id}")
    done_path = base + ".done"

    def copy_once() -> None:
        try:
            os.close(os.open(base + ".lock", os.O_CREAT | os.O_EXCL | os.O_WRONLY))
        except FileExistsError:
            deadline = time.monotonic() + 600
            while not os.path.exists(done_path):
                if time.monotonic() > deadline:
                    raise TimeoutError(f"another xdist worker never finished {real_copy.__name__} "
                                       f"({done_path} missing after 600 s)")
                time.sleep(0.1)
            return
        real_copy()
        with open(done_path, "w", encoding="utf-8"):
            pass

    return copy_once


def pytest_collection_modifyitems(config, items) -> None:  # noqa: ARG001 — pytest hook signature
    """Keep ``test/webhost`` independent of how xdist splits it across workers.

    Guards the static-docs rebuild (``_copy_static_docs_once_per_run``), and
    makes ``WebHost.get_app()`` idempotent:

    ``test/webhost/__init__.py`` (upstream) calls ``get_app()`` in every test
    class's ``setUpClass``, and each call re-registers the ``api`` blueprint on
    the one global Flask app. It only tolerates the repeat when the app has
    already served a request: Flask then raises an ``AssertionError`` that the
    base class catches. If the first class a process runs makes no request
    (``TestSUUID`` makes none), the next class gets Flask's ``ValueError: The
    name 'api' is already registered for this blueprint`` instead, which is not
    caught, and every test in that class errors in setup.

    Whether that happens depends on which classes share a process, i.e. on
    ``pytest -n auto``'s worker count, i.e. on the CI runner's core count
    (main ``04835362a3``: macOS py3.13, 5 workers, 30 errors; the same SHA
    passed with 3). It reproduces in ONE process:
    ``pytest test/webhost/test_suuid.py test/webhost/test_tracker.py``.
    ``--dist loadfile`` would not fix it — two files on one worker still
    collide. The base class assumes one app with one config, so return the
    first app on every later call.
    """
    del config
    _mark_world_items(items)
    if not any(_is_webhost_test(item) for item in items):
        return

    import WebHost

    if getattr(WebHost.get_app, "_archipelago_cc_patched", False):
        return
    real_get_app = WebHost.get_app
    apps: list = []

    def get_app_once():
        if not apps:
            apps.append(real_get_app())
        return apps[0]

    get_app_once._archipelago_cc_patched = True
    WebHost.get_app = get_app_once
    WebHost.copy_tutorials_files_to_static = _copy_static_docs_once_per_run(
        WebHost.copy_tutorials_files_to_static)
