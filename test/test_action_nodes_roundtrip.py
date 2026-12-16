"""An Action Nodes world survives the world_generator -> package -> export round trip, in its own slot, and what it
sends its client says nothing of the source seed's placements.

The runtime loads a slot's world from `action_nodes[<p>]` (frontend/modules/actionNodes/actionNodesRuntime.js), so an
export without it opens no Action Nodes world. Here: the generator writes the slot's block to
`_worldgen_action_nodes.json`, the export handler puts it back under the EXPORTING player, and the exporter's key
lists slice it, so a `_P<n>` file carries its own slot's block and no other's. The package's `worldgen_rules`
document (what a browser connected to the room loads) carries the block too.

The committed sources are the Action Nodes presets whose world names a mystery case, read off disk.
"""
import json
import sys
from pathlib import Path

import pytest

from exporter.exporter import DESIRED_KEY_ORDER, create_ordered_export_data
from exporter.games.base.handler import BaseGameExportHandler
from world_generator._embedded_rules import ACTION_LOGIC_FILL_KEYS, WORLDGEN_RULES_FILE
from world_generator.generator import WorldGenerator

ROOT = Path(__file__).resolve().parent.parent
BLOCK_FILE = '_worldgen_action_nodes.json'


def _load(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def _mystery_sources():
    out = {}
    for path in sorted((ROOT / 'frontend/presets').glob('action_nodes_*/AP_*/AP_*_rules.json')):
        world = _load(path)['world']['1']
        if (world.get('slot_data') or {}).get('mystery'):
            out[path.parent.parent.name] = path
    return out


SOURCES = _mystery_sources()


def _generate(name, out):
    doc = _load(SOURCES[name])
    gen = WorldGenerator(str(SOURCES[name]), output_dir=str(out), force=True, player_id='1',
                         game_name=f"Mystery - {doc['action_nodes']['1']['name']}", canonical_seed=1,
                         victory_location=True)
    gen.load()
    gen.generate()
    return out


@pytest.fixture(scope='module')
def packages(tmp_path_factory):
    root = tmp_path_factory.mktemp('action_nodes_packages')
    return {name: _generate(name, root / name) for name in SOURCES}


def _world_of(package):
    """A world object whose module is a package holding `package`'s data files (the handler reads them through the
    package's loader; the generated code itself is not run here)."""
    name = f'fake_{package.name}'
    home = package.parent / 'importable'
    (home / name).mkdir(parents=True, exist_ok=True)
    (home / name / '__init__.py').write_text('', encoding='utf-8')
    for path in package.glob('_worldgen_*.json'):
        (home / name / path.name).write_bytes(path.read_bytes())
    if str(home) not in sys.path:
        sys.path.insert(0, str(home))
    world = type('FakeWorld', (), {})
    world.__module__ = name
    return world()


def _export(packages_by_player):
    data = {}
    for player, package in packages_by_player.items():
        world = _world_of(package)
        BaseGameExportHandler().preprocess_world_data(world, data, player)
    return data


def test_the_six_cases_are_the_sources():
    assert len(SOURCES) == 6, sorted(SOURCES)


@pytest.mark.parametrize('name', sorted(SOURCES))
def test_the_package_and_its_document_carry_the_block(packages, name):
    block = _load(SOURCES[name])['action_nodes']['1']
    assert _load(packages[name] / BLOCK_FILE) == block
    envelope = _load(packages[name] / WORLDGEN_RULES_FILE)
    assert envelope['doc']['action_nodes'] == {envelope['player']: block}


def test_one_case_as_player_two_lands_in_slot_two_only(packages):
    name = 'action_nodes_noon_bell'
    block = _load(SOURCES[name])['action_nodes']['1']
    data = _export({2: packages[name]})
    assert data['action_nodes'] == {'2': block}
    assert create_ordered_export_data(data, player_id='2')['action_nodes'] == {'2': block}
    assert 'action_nodes' not in create_ordered_export_data(data, player_id='1'), "another slot's file carries it"
    assert create_ordered_export_data(data)['action_nodes'] == {'2': block}
    assert 'action_nodes' in DESIRED_KEY_ORDER


def test_two_cases_in_one_multiworld_do_not_mix(packages):
    names = {1: 'action_nodes_noon_bell', 3: 'action_nodes_last_tide'}
    data = _export({p: packages[n] for p, n in names.items()})
    for player, name in names.items():
        source = _load(SOURCES[name])
        sliced = create_ordered_export_data(data, player_id=str(player))
        for key in ('action_nodes', 'preset_sidecars', 'loop_costs', 'discovery_mode'):
            assert sliced[key] == {str(player): source[key]['1']}, (player, key)
        assert sliced['procgen_metadata'][str(player)]['graph_id'] == source['action_nodes']['1']['graph_id']


def _pairs(doc):
    """The source seed's own location -> item pairs (the goal's is the world's, on every seed)."""
    goal = doc['game_info']['1']['completion_condition']['item']
    return {loc['name']: loc['item']['name'] for region in doc['regions']['1'].values()
            for loc in region['locations'] if loc.get('id') is not None and loc['item']['name'] != goal}


def _objects_pairing(node, pairs, path=''):
    """Paths where one object names a location and, beside it, the item the source seed put there."""
    hits = []
    if isinstance(node, dict):
        texts = {v for v in node.values() if isinstance(v, str)}
        hits += [f'{path}/{k}' for k, v in node.items() if isinstance(v, str) and pairs.get(k) == v]
        hits += [path for loc in texts & set(pairs) if pairs[loc] in texts and pairs[loc] != loc]
        for key, value in node.items():
            if isinstance(value, dict) and key in pairs and value.get('name') == pairs[key]:
                hits.append(f'{path}/{key}')
            hits += _objects_pairing(value, pairs, f'{path}/{key}')
    elif isinstance(node, list):
        for i, value in enumerate(node):
            hits += _objects_pairing(value, pairs, f'{path}[{i}]')
    return hits


@pytest.mark.parametrize('name', sorted(SOURCES))
def test_nothing_sent_tells_the_source_seeds_placements(packages, name):
    source = _load(SOURCES[name])
    pairs = _pairs(source)
    assert _objects_pairing(source['procgen_metadata'], pairs), 'the premise: the source report does tell them'
    envelope = _load(packages[name] / WORLDGEN_RULES_FILE)
    assert _objects_pairing(envelope, pairs) == []
    metadata = _load(packages[name] / '_worldgen_procgen_metadata.json')
    assert _objects_pairing(metadata, pairs) == []
    for logic in (envelope['doc']['procgen_metadata'][envelope['player']]['action_logic'], metadata['action_logic']):
        assert not set(ACTION_LOGIC_FILL_KEYS) & set(logic)
        assert logic['targets'] == source['procgen_metadata']['1']['action_logic']['targets'], 'the logic is kept'
