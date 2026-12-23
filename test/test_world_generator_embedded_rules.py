"""The rules document a world_generator package sends in slot_data (`worldgen_rules`, _embedded_rules.py).

Pins, over every committed package (scripts/data/worldgen-package-recipes.json):
- IDENTITY: the shipped document's game, world game, location name -> id, item name -> id and region set
  equal the package's own exporter export (frontend/presets/<pkg>/AP_14089154938208861744/). That is what
  the client's ID check (checkLocalWorld) compares. procgen_maze_worldgen has no export; it is checked
  against the generated Python's tables instead (as are all the others).
- NO PLACEMENT: after the strip, no object pairs a location with the item the export placed there (the
  research's leak scan, as a test).
- The cap: 0 sends nothing; under the cap sends the envelope; over the cap sends only the omitted note.
- A PACKED .apworld (a zip on sys.path, as AP loads custom_worlds) reads its _worldgen_rules.json and its
  _worldgen_options.json through pkgutil (the old open() path silently ran seed 1 on default options).
"""

import importlib
import json
import re
import sys
import zipfile
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

from world_generator._embedded_rules import (  # noqa: E402
    OMITTED_KEY, SLOT_DATA_KEY, WORLDGEN_RULES_FILE, WORLDGEN_RULES_FORMAT, strip_placements)

RECIPES = json.loads((REPO / 'scripts' / 'data' / 'worldgen-package-recipes.json').read_text())['packages']
EXPORT_SEED = 'AP_14089154938208861744'


def _envelope(package):
    return json.loads((REPO / 'worlds' / package / WORLDGEN_RULES_FILE).read_bytes())


def _export(package):
    path = REPO / 'frontend' / 'presets' / package / EXPORT_SEED / f'{EXPORT_SEED}_rules.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else None


def _identity(doc, p):
    locations, regions = {}, set()
    for name, region in doc['regions'][p].items():
        regions.add(name)
        for loc in region.get('locations') or []:
            locations[loc['name']] = loc.get('id')
    items = {name: it.get('id') for name, it in doc['items'][p].items()}
    return {'game': doc['game_name'], 'world_game': doc['world'][p].get('game'),
            'locations': locations, 'items': items, 'regions': regions}


def _placements(doc):
    out = {}
    for regions in doc['regions'].values():
        for region in regions.values():
            for loc in region.get('locations') or []:
                item = loc.get('item')
                if loc.get('id') is None:
                    continue  # an event's item is fixed by the world, not a placement: it is KEPT
                if isinstance(item, dict) and item.get('name') and item['name'] != loc['name']:
                    out[loc['name']] = item['name']
    return out


def _leaks(node, placed, path='', hits=None):
    """Paths of objects that still pair a placed location with its placed item."""
    hits = [] if hits is None else hits
    if isinstance(node, dict):
        strings = {v for v in node.values() if isinstance(v, str)} | {k for k, v in node.items() if isinstance(v, str)}
        for key, value in node.items():
            if isinstance(value, str) and placed.get(key) == value:
                hits.append(f'{path}/{key}')
        for loc in strings & set(placed):
            if placed[loc] in strings and placed[loc] != loc:
                hits.append(path)
        for key, value in node.items():
            _leaks(value, placed, f'{path}/{key}', hits)
    elif isinstance(node, list):
        for i, value in enumerate(node):
            _leaks(value, placed, f'{path}[{i}]', hits)
    return hits


@pytest.mark.parametrize('package', sorted(RECIPES))
def test_the_envelope_names_its_format_and_player(package):
    env = _envelope(package)
    assert env['format'] == WORLDGEN_RULES_FORMAT
    assert env['player'] in env['doc']['world']
    assert env['doc']['game_name'] == RECIPES[package]['game_name']


@pytest.mark.parametrize('package', sorted(p for p in RECIPES if _export(p) is not None))
def test_identity_equals_the_packages_own_export(package):
    env, export = _envelope(package), _export(package)
    mine, theirs = _identity(env['doc'], env['player']), _identity(export, '1')
    for key in mine:
        assert mine[key] == theirs[key], f'{package}: {key} differs from its export'


@pytest.mark.parametrize('package', sorted(RECIPES))
def test_identity_equals_the_generated_python(package):
    """The document's ids are the generated world's own tables (the check that covers procgen_maze too)."""
    module = importlib.import_module(f'worlds.{package}')
    world = next(v for v in vars(module).values()
                 if isinstance(v, type) and getattr(v, '__module__', '') == module.__name__
                 and hasattr(v, 'location_name_to_id') and hasattr(v, 'game'))
    env = _envelope(package)
    ident = _identity(env['doc'], env['player'])
    assert ident['game'] == world.game
    assert {n: i for n, i in ident['locations'].items() if i is not None} == dict(world.location_name_to_id)
    assert {n: i for n, i in ident['items'].items() if i is not None} == dict(world.item_name_to_id)


@pytest.mark.parametrize('package', sorted(p for p in RECIPES if _export(p) is not None))
def test_no_placement_survives_the_strip(package):
    """No object in the shipped document pairs a location with the item its export placed there."""
    export = _export(package)
    placed = _placements(export)
    assert placed, f'{package}: the export has no placements to scan for'
    assert _leaks(_envelope(package)['doc'], placed) == []
    assert _leaks(strip_placements(json.loads(json.dumps(export))), placed) == [], \
        'the strip must clean the export itself too (a source that IS an export)'


@pytest.mark.parametrize('package', sorted(RECIPES))
def test_every_event_location_keeps_its_item(package):
    """An ID-less location in the shipped document names its event item (sdc-connected-events): the
    connected client collects it from this document alone, and no other field pairs the two."""
    env = _envelope(package)
    bare = [loc['name'] for region in env['doc']['regions'][env['player']].values()
            for loc in region.get('locations') or [] if loc.get('id') is None
            and not (isinstance(loc.get('item'), dict) and loc['item'].get('name'))]
    assert bare == [], f'{package}: {len(bare)} event location(s) with no item, e.g. {bare[:3]}'


def test_the_strip_removes_every_listed_field():
    doc = {
        'canonical_placements': {}, 'is_canonical': True, 'generation_seed': 1, 'seed_name': 's',
        'player_names': {}, 'provenance': {}, 'sphere_log': [],
        'world': {'1': {'slot_data': {}, 'canonical_placements': {}, 'is_vanilla': True, 'preset_label': 'x',
                        'er_seed': 1, 'rom_name': 'r', 'options': {'a': 1}}},
        'regions': {'1': {'R': {'locations': [{'name': 'L', 'id': 7, 'item': {'name': 'I'}},
                                              {'name': 'E', 'id': None, 'event': True, 'item': {'name': 'Ev'}}]}}},
        'preset_sidecars': {'1': {'R': {'playable_payload': {
            'items': [{'id': 'I', 'locationName': 'L'}], 'locations': [{'name': 'L', 'item': 'I'}]}}}},
        'procgen_metadata': {'1': {'sphere_plan': {'spheres': [{'items': ['I']}]}}},
    }
    out = strip_placements(doc)
    assert set(out) == {'world', 'regions', 'preset_sidecars', 'procgen_metadata'}
    assert out['world']['1'] == {'options': {'a': 1}}
    assert out['regions']['1']['R']['locations'] == [
        {'name': 'L', 'id': 7}, {'name': 'E', 'id': None, 'event': True, 'item': {'name': 'Ev'}}], \
        'an ID-bearing placement is stripped; an ID-less event keeps its fixed item'
    assert out['preset_sidecars']['1']['R']['playable_payload'] == {
        'items': [{'locationName': 'L'}], 'locations': [{'name': 'L'}]}
    assert out['procgen_metadata']['1']['sphere_plan']['spheres'][0]['items'] == ['I'], 'sphere_plan is KEPT'


# ---- fill_slot_data and the cap ---------------------------------------------------------------------

class _Opt:
    def __init__(self, value):
        self.value = value


def _fake_world(module, cap_kb, **options):
    base = next(v for v in vars(module).values()
                if isinstance(v, type) and getattr(v, '__module__', '') == module.__name__
                and hasattr(v, '_with_embedded_rules'))
    world = object.__new__(type('FakeWorld', (base,), {'player_name': 'P1'}))
    opts = type('O', (), {})()
    opts.rules_in_slot_data_max_kb = _Opt(cap_kb)
    for name, value in options.items():
        setattr(opts, name, _Opt(value))
    world.options = opts
    return world


def test_the_cap_zero_under_and_over(caplog):
    module = importlib.import_module('worlds.cloudberry_sphere_worldgen')
    size_kb = -(-len((REPO / 'worlds' / 'cloudberry_sphere_worldgen' / WORLDGEN_RULES_FILE).read_bytes()) // 1024)

    assert _fake_world(module, 0)._with_embedded_rules({'k': 1}) == {'k': 1}

    sent = _fake_world(module, size_kb)._with_embedded_rules({'k': 1})
    assert sent['k'] == 1 and OMITTED_KEY not in sent
    assert sent[SLOT_DATA_KEY]['format'] == WORLDGEN_RULES_FORMAT
    assert sent[SLOT_DATA_KEY]['doc']['game_name'] == 'Cloudberry Sphere WorldGen'

    with caplog.at_level('WARNING'):
        over = _fake_world(module, size_kb - 1)._with_embedded_rules({'k': 1})
    assert over == {'k': 1, OMITTED_KEY: {'size_kb': size_kb, 'cap_kb': size_kb - 1, 'reason': 'over_cap'}}
    assert any('rules_in_slot_data_max_kb' in r.getMessage() for r in caplog.records)


def test_the_document_carries_the_rolled_options():
    module = importlib.import_module('worlds.cloudberry_sphere_worldgen')
    sent = _fake_world(module, 1024, randomize_items=True, use_canonical_options=False,
                       accessibility=2)._with_embedded_rules({})
    env = sent[SLOT_DATA_KEY]
    options = env['doc']['world'][env['player']]['options']
    assert options['randomize_items'] is True
    assert options['use_canonical_options'] is False
    assert options['accessibility'] == 2
    assert 'rules_in_slot_data_max_kb' not in options, 'a transport-only option, not exported'


def test_option_effects_resolve_in_the_document():
    """seedling_playthrough: Has(Seal, 16) reads the rolled seals_required, and boss_location_items=filler
    trades the bosses' Seals for Nothing in the pool counts, as the export resolves them."""
    module = importlib.import_module('worlds.seedling_playthrough')
    world = _fake_world(module, 1024, seals_required=9, boss_location_items=1, shuffle_staircases=0)
    world.canonical_placements = type(world).canonical_placements
    env = world._with_embedded_rules({})[SLOT_DATA_KEY]
    doc, p = env['doc'], env['player']
    counts = [n['args']['count'] for n in _walk(doc['regions'])
              if n.get('rule') == 'Has' and n.get('args', {}).get('item_name') == 'Seal']
    assert counts and set(counts) == {9}
    base = _envelope('seedling_playthrough')['doc']['itempool_counts'][p]
    pool = doc['itempool_counts'][p]
    assert pool['Seal'] == base['Seal'] - 7
    assert pool['Nothing'] == base.get('Nothing', 0) + 7
    assert doc['world'][p]['options']['seals_required'] == 9

    default = _fake_world(module, 1024, seals_required=16, boss_location_items=0, shuffle_staircases=0)
    default.canonical_placements = type(default).canonical_placements
    assert default._with_embedded_rules({})[SLOT_DATA_KEY] == _envelope('seedling_playthrough'), \
        'at the source options the sent document is the shipped one'


def _walk(node):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk(value)


# ---- a packed .apworld --------------------------------------------------------------------------------

def test_a_packed_apworld_reads_its_package_json(tmp_path, monkeypatch):
    """Generate a package under a fresh game name, zip it (as `--apworld` packs it), import it through
    zipimport, and read both package files through the generated code: the embedded rules and the
    canonical options."""
    import subprocess
    from worlds.AutoWorld import AutoWorldRegister
    recipe = RECIPES['cloudberry_sphere_worldgen']
    alias, game = 'zz_packed_sphere_worldgen', 'Zz Packed Sphere WorldGen'
    out = tmp_path / 'src' / alias
    cmd = [sys.executable, '-m', 'world_generator', recipe['source'], '--output', str(out), '--game-name', game,
           '--force', '--apply-name-substitutions', '--canonical-seed', '1']
    subprocess.run(cmd, cwd=REPO, check=True, capture_output=True)
    root = tmp_path / 'packed.zip'
    with zipfile.ZipFile(root, 'w') as z:
        for f in out.rglob('*'):
            if f.is_file() and '__pycache__' not in f.parts:
                z.write(f, f'{alias}/{f.relative_to(out)}')
    monkeypatch.syspath_prepend(str(root))
    try:
        module = importlib.import_module(alias)
        assert type(module.__spec__.loader).__name__ == 'zipimporter'
        world_cls = next(v for v in vars(module).values()
                         if isinstance(v, type) and getattr(v, '__module__', '') == alias
                         and hasattr(v, '_with_embedded_rules'))
        sent = _fake_world(module, 1024)._with_embedded_rules({})
        assert sent[SLOT_DATA_KEY]['doc']['game_name'] == game

        # _load_canonical_options: the canonical options land (the old open() path raised
        # NotADirectoryError inside the zip, swallowed it, and kept the defaults).
        canonical = json.loads((out / '_worldgen_options.json').read_text())
        scalars = {k: v for k, v in canonical.items() if isinstance(v, (bool, int))}
        assert scalars
        world = object.__new__(world_cls)
        opts = type('O', (), {})()
        for name in canonical:
            setattr(opts, name, _Opt('UNSET'))
        world.options = opts
        world._load_canonical_options()
        assert {name: getattr(opts, name).value for name in scalars} == scalars
    finally:
        AutoWorldRegister.world_types.pop(game, None)
        for name in [m for m in sys.modules if m == alias or m.startswith(alias + '.')]:
            del sys.modules[name]


def test_the_exporter_drops_the_document_from_the_exported_slot_data():
    """An export of a package must not carry its own document again (world[p].slot_data.worldgen_rules)."""
    src = (REPO / 'exporter' / 'games' / 'base' / 'world_data.py').read_text(encoding='utf-8')
    assert re.search(r"k != 'worldgen_rules'", src)
    for package in sorted(p for p in RECIPES if _export(p) is not None):
        slot_data = _export(package)['world']['1'].get('slot_data') or {}
        assert SLOT_DATA_KEY not in slot_data, f'{package}: the export re-embeds worldgen_rules'


# ---- Exit names: the document names its exits as the built world does (sdc-worldgen-exit-names) ----------------

EMBEDDING_PACKAGES = sorted(p.parent.name for p in (REPO / 'worlds').glob(f'*/{WORLDGEN_RULES_FILE}'))


def _regions_py_exits(package):
    """{(source region, entrance name, target region)} of the package's Regions.py `_create_entrance` calls."""
    import ast
    tree = ast.parse((REPO / 'worlds' / package / 'Regions.py').read_text(encoding='utf-8'))
    out = set()
    for node in ast.walk(tree):
        if (isinstance(node, ast.Call) and getattr(node.func, 'id', None) == '_create_entrance'
                and len(node.args) == 3):
            src, dst, name = node.args
            out.add((ast.literal_eval(src.slice), ast.literal_eval(name), ast.literal_eval(dst.slice)))
    return out


def _doc_exits(envelope):
    regions = envelope['doc']['regions'][envelope['player']]
    return {(rn, x['name'], x.get('connected_region')) for rn, r in regions.items() for x in r.get('exits') or []}


def test_every_embedding_package_is_measured():
    """The guard below covers every package that ships a document, not only the recipe table's."""
    assert 'procgen_maze_worldgen' in EMBEDDING_PACKAGES
    assert set(RECIPES) <= set(EMBEDDING_PACKAGES)


@pytest.mark.parametrize('package', EMBEDDING_PACKAGES)
def test_the_document_exits_are_the_generated_regions(package):
    """Every exit the shipped document names (source, name, target) is an entrance of the package's Regions.py,
    and the other way round. A room sends this document; an exit the world lacks reads as another world."""
    if not (REPO / 'worlds' / package / 'Regions.py').is_file():
        pytest.skip(f'{package} has no generated Regions.py')
    doc, built = _doc_exits(_envelope(package)), _regions_py_exits(package)
    assert built, f'{package}: no _create_entrance call parsed from Regions.py'
    assert doc == built, (f'{package}: document-only {sorted(doc - built)[:4]}, '
                          f'Regions.py-only {sorted(built - doc)[:4]}')


def _shared_exit_source():
    return {
        'game_name': 'G', 'world': {'1': {'game': 'G'}},
        'items': {'1': {}},
        'regions': {'1': {
            'Menu': {'name': 'Menu', 'exits': [{'name': 'Start', 'connected_region': 'A'}]},
            'A': {'name': 'A', 'exits': [{'name': 'exit_1', 'connected_region': 'B'},
                                         {'name': 'B', 'connected_region': 'B'}]},
            'B': {'name': 'B', 'exits': [{'name': 'exit_1', 'connected_region': 'A'}]},
        }},
        'preset_sidecars': {'1': {'A': {'exits': [{'exit_id': 'exit_1', 'exitName': 'exit_1'}]}}},
    }


def _written_doc(source):
    """The document the generator writes for ``source`` (generator.py: build_embedded_rules_doc, then
    name_built_exits)."""
    from world_generator._embedded_rules import build_embedded_rules_doc
    from world_generator.extractors import name_built_exits
    return name_built_exits(build_embedded_rules_doc(source, '1', 'G', 'g_worldgen'), '1')


def test_the_generator_names_the_document_exits():
    """generator.py applies name_built_exits to the document it writes. (End to end, the freshness check
    regenerates every package and the guard above compares each document with its Regions.py.)"""
    src = (REPO / 'world_generator' / 'generator.py').read_text(encoding='utf-8')
    assert src.index('name_built_exits(rules_doc, self.player_id)') > src.index('rules_doc = build_embedded_rules_doc(')


def test_the_doc_writer_prefixes_a_shared_exit_name_as_extract_regions_does():
    from world_generator.extractors import extract_regions
    source = _shared_exit_source()
    doc = _written_doc(source)
    names = {(rn, x['name']) for rn, r in doc['regions']['1'].items() for x in r['exits']}
    assert names == {('Menu', 'Start'), ('A', 'A__exit_1'), ('A', 'B'), ('B', 'B__exit_1')}
    _, built = extract_regions(copy_of(source), player_id='1')
    assert {(e.source_region, e.name) for e in built.values()} == names
    # Region-scoped references stay as the exporter's export of the built world keeps them.
    assert doc['preset_sidecars']['1']['A']['exits'][0] == {'exit_id': 'exit_1', 'exitName': 'exit_1'}
    # The source is not modified.
    assert source['regions']['1']['A']['exits'][0]['name'] == 'exit_1'


def test_the_doc_writer_leaves_unique_exit_names_alone():
    source = _shared_exit_source()
    source['regions']['1']['B']['exits'][0]['name'] = 'exit_2'
    doc = _written_doc(source)
    names = {(rn, x['name']) for rn, r in doc['regions']['1'].items() for x in r['exits']}
    assert names == {('Menu', 'Start'), ('A', 'exit_1'), ('A', 'B'), ('B', 'exit_2')}


def copy_of(value):
    import copy
    return copy.deepcopy(value)
