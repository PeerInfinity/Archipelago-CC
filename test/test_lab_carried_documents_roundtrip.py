"""
SC (the self-contained lab set): a lab world's carried documents survive the
world_generator -> Generate.py export round trip.

A lab-made Seedling rules.json carries its level set and its stamped atlas
beside their references, `region_atlas["<p>"].level_set_document` and
`atlas_document` (frontend/modules/procgenCore/levelSetReference.js,
carriedAtlas.js), so the rules alone play. The Python side never reads
it: world_generator writes the slot's WHOLE `region_atlas` block into the
package (`_worldgen_region_atlas.json`), and the export handler re-injects
that block by presence under the exporting player. So the document comes
back value-equal, and a JS host's checks (the set's content hash, the
atlas's stamp — both over the parsed document, canonical key order) pass on
the Generate'd rules exactly as they did on the source. Measured end to end on the vanilla-116 lab set
(hash 1040ace1 before and after Generate.py --seed 1).

These rows pin both halves on a source that carries the field:
  · the generator writes the slot's block with the document, value-equal;
  · the handler re-injects that block, document included, under its player.
"""
import copy
import importlib
import json
import sys
from pathlib import Path

import pytest

from exporter.games.base.handler import BaseGameExportHandler


ROOT = Path(__file__).resolve().parent.parent
PLAYTHROUGH = ROOT / "frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json"

# A small level-set document: what the lab writes is the stamped set (any JSON
# object with `set_id` and `rooms`); the Python side carries it as data.
CARRIED_SET = {
    "set_id": "lab-test-set-0a1b2c3d",
    "schema_version": 1,
    "start": {"room": 0},
    "rooms": [
        {"name": "room-0", "source": {"record": {"width": 4, "height": 2, "layers": [{"tiles": [1, 2, 3, 4, 5, 6, 7, 8]}]}}},
        {"name": "röom-1 ✓", "source": {"record": {"width": 2, "height": 1, "layers": [{"tiles": [0, 1.5]}]}}},
    ],
    "provenance": {"content_hash": "0a1b2c3d"},
}
CARRIED_ATLAS = {
    "atlas_id": "seedling-lab-0000abcd",
    "schema_version": 1,
    "game": "seedling",
    "tile_space": {"tile_size": 16, "map_source": "level-set-rooms-12345678"},
    "regions": [{"region_id": "level_0", "bounds": [0, 0, 4, 2]}],
    "provenance": {"content_hash": "0000abcd"},
}

_MODULES = []


@pytest.fixture
def cleanup_fake_module(tmp_path):
    yield
    while _MODULES:
        sys.modules.pop(_MODULES.pop(), None)
    sys.path[:] = [p for p in sys.path if p != str(tmp_path)]


def _source_with_carried_set(tmp_path):
    source = json.loads(PLAYTHROUGH.read_text(encoding="utf-8"))
    slot = source["region_atlas"]["1"]
    slot["level_set"] = {"set_id": CARRIED_SET["set_id"], "content_hash": "0a1b2c3d"}
    slot["level_set_document"] = copy.deepcopy(CARRIED_SET)
    slot["atlas_document"] = copy.deepcopy(CARRIED_ATLAS)
    path = tmp_path / "lab_rules.json"
    path.write_text(json.dumps(source), encoding="utf-8")
    return source, path


def test_the_generator_writes_the_slot_block_with_its_carried_documents(tmp_path):
    from world_generator.generator import WorldGenerator

    source, path = _source_with_carried_set(tmp_path)
    gen = WorldGenerator(str(path), output_dir=str(tmp_path / "pkg"), force=True, player_id="1")
    gen.load()
    gen.generate()

    written = json.loads((tmp_path / "pkg" / "_worldgen_region_atlas.json").read_text(encoding="utf-8"))
    assert written == source["region_atlas"]["1"]
    assert written["level_set_document"] == CARRIED_SET
    assert written["level_set"] == source["region_atlas"]["1"]["level_set"]
    assert written["atlas_document"] == CARRIED_ATLAS


def test_the_handler_reinjects_the_carried_documents_under_the_exporting_player(tmp_path, cleanup_fake_module):  # noqa: ARG001
    block = {"atlas_id": "seedling-lab-0000abcd", "game": "seedling", "map_document": "watch.html set editor",
             "level_set": {"set_id": CARRIED_SET["set_id"], "content_hash": "0a1b2c3d"},
             "level_set_document": copy.deepcopy(CARRIED_SET),
             "atlas_document": copy.deepcopy(CARRIED_ATLAS)}
    pkg = tmp_path / "fake_lab_world"
    pkg.mkdir()
    (pkg / "__init__.py").write_text("", encoding="utf-8")
    # world_generator writes the block indented (json.dumps(..., indent=2)); the round trip is by value
    (pkg / "_worldgen_region_atlas.json").write_text(json.dumps(block, indent=2), encoding="utf-8")
    sys.path.insert(0, str(tmp_path))
    importlib.invalidate_caches()
    importlib.import_module("fake_lab_world")
    _MODULES.append("fake_lab_world")
    world = type("FakeWorld", (), {"__module__": "fake_lab_world"})()

    export_data = {}
    BaseGameExportHandler().preprocess_world_data(world, export_data, 3)

    assert export_data["region_atlas"] == {"3": block}
    assert export_data["region_atlas"]["3"]["level_set_document"] == CARRIED_SET
    assert export_data["region_atlas"]["3"]["atlas_document"] == CARRIED_ATLAS
