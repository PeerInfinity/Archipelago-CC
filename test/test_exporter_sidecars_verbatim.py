"""
The export's field exclusion (`item_rule`, `entrances`) is about Archipelago regions and locations. A `preset_sidecars`
block is the substrate's own document: it goes out value for value. A maze sidecar's `shared_world.entrances` is where
the player stands on arrival; a world that lost it was refused by the app in 213 of 262 regions.
"""
import copy
import functools
import json
import subprocess
from pathlib import Path

import pytest

from exporter.exporter import EXCLUDED_FIELDS, apply_field_exclusions

ROOT = Path(__file__).resolve().parent.parent


def _keys(node):
    if isinstance(node, dict):
        for key, value in node.items():
            yield key
            yield from _keys(value)
    elif isinstance(node, list):
        for value in node:
            yield from _keys(value)


@functools.lru_cache(maxsize=None)
def _one_preset_per_game_directory():
    """The first committed rules.json of every preset directory that carries sidecars."""
    files = subprocess.run(["git", "ls-files", "frontend/presets/*_rules.json"], cwd=ROOT, check=True,
                           capture_output=True, text=True).stdout.split("\n")
    chosen = {}
    for name in filter(None, files):
        directory = Path(name).parts[2]
        if directory not in chosen:
            data = json.loads((ROOT / name).read_text(encoding="utf-8"))
            if any((data.get("preset_sidecars") or {}).values()):
                chosen[directory] = data
    return chosen


def test_the_excluded_fields_leave_regions_and_locations_and_not_the_sidecars():
    sidecars = {"1": {"A": {"playable_payload": {"shared_world": {"entrances": {"A": {"x": 1, "y": 2}}}, "item_rule": 1}}}}
    data = {
        "regions": {"1": {"A": {"entrances": [{"name": "in"}], "exits": [], "locations": [{"name": "l", "item_rule": 1}]}}},
        "preset_sidecars": sidecars,
        "world": {"1": {}},
    }
    before = copy.deepcopy(data)
    out = apply_field_exclusions(data)
    assert out["regions"] == {"1": {"A": {"exits": [], "locations": [{"name": "l"}]}}}
    assert out["preset_sidecars"] == sidecars
    assert list(out) == list(before)
    assert data == before


def test_every_committed_kind_of_sidecar_goes_out_as_it_came():
    presets = _one_preset_per_game_directory()
    assert presets
    for directory, data in presets.items():
        out = apply_field_exclusions(data)
        assert out["preset_sidecars"] == data["preset_sidecars"], directory
        rest = {key: value for key, value in out.items() if key != "preset_sidecars"}
        assert not EXCLUDED_FIELDS & set(_keys(rest)), directory


def test_the_population_holds_a_sidecar_that_uses_an_excluded_name():
    """Without one the row above could not fail."""
    if not any(EXCLUDED_FIELDS & set(_keys(d["preset_sidecars"])) for d in _one_preset_per_game_directory().values()):
        pytest.fail("no committed sidecar uses an excluded field name any more")
